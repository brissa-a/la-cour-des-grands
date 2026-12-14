# Pipeline

Builds the v2 data of [cour-des-grands.fr](https://cour-des-grands.fr) from the Assemblée nationale open data, cuts out the deputies' photos, and publishes the result as an immutable snapshot in a local data root, which the site serves under `/data/v2/`.

## Running

```bash
npm install
npm run pipeline -- --data-root /path/to/data-root   # or LCDG_DATA_ROOT=/path/to/data-root
```

| Option | Effect |
|---|---|
| `--data-root <dir>` | Data root to publish to. Falls back to `LCDG_DATA_ROOT`, then to `/data`. The directory must exist. |
| `<job>` | Runs one job (e.g. `photos`, `deputies/init.csv`) into `output/` and publishes nothing. |
| `--skip-new-cutouts` | Computes no cutout: each photo waiting for one keeps its previous cutout, or the official photo (see [Photos](#photos)). |
| `--publish-rejected <version>` | Publishes a snapshot the guards refused, as is, once you have inspected it. Runs no job. Never used by the scheduled run. |
| `--push-to-remote` | After a run that publishes or finds nothing new, mirrors the current snapshot, photos included, to `v2/` on `main` of [brissa-a/lcdg-data](https://github.com/brissa-a/lcdg-data). Refused (exit 1, after `last.json`) while `https://cour-des-grands.fr/data/v2/current.json` names no version: a site that still reads its data from that repository cannot resolve the snapshot's relative photo paths. |

State kept between runs, next to the code: `cache/` (downloads: `cache/sources/`, the deputies, votes and communes, fetched again once 12 hours old, so the 07:00 run reuses a copy written after 19:00 the day before; `cache/downloads/`, pinned by sha256, kept) and `output/photos/` (cutouts, `registry.json`, `failures.json`, and `uncut/`, the official photos as webp; losing it means cutting out every photo again). `output/v2/` is the working copy of the last build: only the files its `catalog.json` lists are published.

A download into `cache/` is tried 4 times, 5, 20 then 60 s apart (or after the server's `Retry-After`, 2 minutes at most), when the connection fails or is cut mid-file, no response comes within 30 s, no data for 60 s, or the server answers 408, 429 or 5xx; any other HTTP error fails at once. A file is cached only once complete. Each retry logs one line naming the URL, and the last failure fails the run.

A run holds `<root>/v2/.lock` from start to end, since two runs would share `cache/` and `output/` as well as the data root: a run started meanwhile exits with 4 and changes nothing. The lock is released on exit, and on `SIGINT` and `SIGTERM`, which also kill the cutout in progress; after a `SIGKILL` or an out-of-memory kill it stays, its content names the process that held it, and the next runs exit with 4 until it is deleted by hand. A single-job run takes no lock.

## Photos

The `photos` job downloads each deputy's official photo (`output/photos/originals/`, refreshed after 24 hours; when the Assemblée nationale cannot serve it, the previous one is kept, and a deputy without one gets no photo), then cuts out the ones whose cutout is missing or was made from another photo or model, with [BRIA RMBG 2.0](https://huggingface.co/briaai/RMBG-2.0) on the CPU, deputies in office first. A cutout never stops the data from being published:

- the cutouts start once every other data file is built, so that none runs beside the address files (1.7 to 2 GB);
- each cutout runs in a process of its own (`src/photos/cutoutChild.ts`), killed after 10 minutes, which makes itself the kernel's first pick (`oom_score_adj` 1000) before loading onnxruntime: when the kernel kills it for memory, the run goes on;
- a run starts no new cutout after 30 minutes of them; the photos left wait for the next run;
- a photo whose cutout failed is tried again after 7 days, or as soon as its official photo or the model changes (`failures.json`). Each cutout is recorded there as failed before it starts, and cleared when it succeeds: a run killed during a cutout does not start with the same photo the next night;
- until its cutout is done, a deputy keeps the previous cutout, or gets the official photo as is, background included, as webp (`uncut/`): the site shows it as it would a cutout. A photo that cannot be read at all is left out.

`last.json` counts the cutouts that failed during the run, and the photos still waiting.

## Data root

```
<root>/v2/
  current.json                 {"version":"<40 hex>","publishedAt":"<ISO 8601 UTC>"}
  <version>/                   one complete, immutable snapshot
    catalog.json, deputies/…, votes/…, seats/…, communes/…, constituencies/…
    photos/<deputy id>.webp
  .store/<sha256>              one read-only copy of each file content, hard-linked into the snapshots
  .rejected/<version>/         snapshots the guards refused, the 3 newest
  .runs/last.json              summary of the last run
  .staging/                    work in progress
  .trash/                      versions being deleted
  .lock                        held by the run in progress
```

- A snapshot is assembled in `.staging/`, then renamed to `<version>/`: a visible snapshot is always complete. A `<version>/` folder already there is reused only when its files hash to that version; otherwise it is replaced.
- `current.json` is replaced atomically (temporary file in `v2/`, then rename), once the snapshot is in place.
- The `photo` column holds paths relative to the snapshot root (`photos/PA1592.webp`).
- The ten most recently published versions are kept, plus the one `current.json` names. An older version is first renamed into `.trash/`, then deleted, so a deletion cut short never leaves part of a version in `v2/`. A store entry that no snapshot links to any more is deleted.
- Folders are `0755`, `current.json` `0644` and snapshot files `0444`, whatever the umask of the run: the server reads them as another user.
- Hidden entries (`.store`, `.rejected`, `.runs`, `.staging`, `.trash`, `.lock`) are not published data.

### Version

The version is the SHA-1 of the snapshot's manifest: one `<sha256>  <path>\n` line per file, sorted by path in byte order. The same content always gives the same version, so publishing it again does nothing. To check a snapshot by hand:

```bash
cd <root>/v2/<version>
find . -type f | sed 's|^\./||' | LC_ALL=C sort | while read -r f; do sha256sum "$f"; done | sha1sum
```

`catalog.json` carries the build date and `deputies/init.csv` the deputies' ages, so a run on another day usually gives a new version.

## Guards

Before `current.json` moves, the candidate is checked, against the current version when there is one:

- at least 550 deputies, and no more than 2 % fewer than in the current version;
- no fewer votes than in the current version;
- at least 550 constituencies on the map (`constituencies/map.geojson`), and no fewer than in the current version;
- every entry and every column of the current catalog still there; for a generated-columns file (a bill's votes in `deputies/votes/`, named after the bill's title) each of its columns must be in a generated-columns file of the same folder, itself or another: a renamed bill moves its votes to a new file and the run logs the move, a file may lose votes to another file whose name it takes over, and a vote found in no such file is refused, whether or not its file kept its name;
- no empty file;
- each catalog entry matches its file: size, row count, header; in a GeoJSON file, each feature's properties are the key then the catalog's columns, in that order;
- each GeoJSON feature is a MultiPolygon of closed rings, each of at least four [longitude, latitude] positions within ±180 and ±90;
- every file the catalog references exists, and every value of an `image` column is the path of a file of the snapshot;
- no more than 5 % fewer filled values in an `image` column (the photos) than in the current version.

A refused candidate is moved to `.rejected/<version>/` and `current.json` stays as it was. Once inspected, `--publish-rejected <version>` publishes it.

## Exit codes and run summary

| Code | Meaning |
|---|---|
| 0 | Published, or unchanged |
| 1 | Failure: nothing published, or the mirror failed |
| 3 | Refused by the guards: nothing published |
| 4 | Another run holds the lock: nothing done, `last.json` untouched |
| 5 | Published, but old versions could not be pruned: see `warning` |
| other | Crash |

Every run writes `<root>/v2/.runs/last.json`:

```json
{
 "startedAt": "2026-11-07T04:00:00.000Z",
 "finishedAt": "2026-11-07T04:01:00.000Z",
 "status": "published | unchanged | rejected | failed",
 "exitCode": 0,
 "version": "<40 hex>, null on failure",
 "previousVersion": "<40 hex> or null",
 "forced": false,
 "counts": { "deputies": 654, "votes": 9759, "newVotes": 3 },
 "refusals": ["one sentence per refusal"],
 "warning": null,
 "cutouts": { "failed": [{ "id": "PA1008", "reason": "killed by SIGKILL, most likely for lack of memory" }], "waiting": 2 },
 "unseated": ["PA796046"],
 "error": null
}
```

`counts`, `cutouts` and `unseated` are `null` on failure, and `cutouts` and `unseated` for a `--publish-rejected` run, which builds no file. `unseated` lists the deputies in office the Assemblée has not given a seat yet, as it publishes a deputy who just took office for a day or so: they are in `deputies/` but on no seat of `seats/hemicycle.csv`, and their constituency is not shown vacant. `cutouts.waiting` counts the photos still without a cutout of their current photo, besides those that failed. `newVotes` is `null` when there was no previous version. `warning` names a retention that failed after the publication or the refusal was settled. `forced` is `true` for a `--publish-rejected` run, whose `refusals` are those it overrode. When the data root is not a directory, the run exits with 1 and writes nothing. A `--push-to-remote` mirror that fails exits with 1 after `last.json` has recorded the publication.

## On the Dedibox

The service `lcdg-pipeline` of the server's compose project (`server/deploy/docker-compose.yml`, deployed by `server/deploy/deploy.sh`) runs this image (`deploy/Dockerfile`): uid 10002, read-only, the data root on the volume `lcdg-data` at `/data`, `cache/` and `output/` on the volumes `lcdg_pipeline-cache` and `lcdg_pipeline-output`, 2 CPUs at a quarter of the default weight, 8 GB of memory. [supercronic](https://github.com/aptible/supercronic) runs `node src/scheduled/main.ts run` every night at 07:00, Paris time (`deploy/crontab`), once the Assemblée serves its exports of the night, regenerated around 02:33 and cached 4 hours, and waits on `SIGTERM` for the run in progress.

`src/scheduled/main.ts` wraps a run of the pipeline with alerts to Alexis's phone, through https://ntfy.kxv.fr as the user `lcdg_pipeline`, whose token is `NTFY_TOKEN`. The news is written by Claude (`claude-sonnet-5-5`, Anthropic API) when `ANTHROPIC_API_KEY` holds a key; `deploy.sh` reads it from `~/.config/anthropic/lcdg_pipeline-key` on the Mac, as it reads the ntfy token, and deploys without it, with a warning:

| Command | Effect |
|---|---|
| `check` | Exits 0 when `NTFY_TOKEN` is a token ntfy accepts for `lcdg_pipeline` and the data root is a directory this user can write, 78 otherwise, and says whether Claude writes the news and whether it searches the web. The container runs it before the scheduler (`deploy/scheduler.sh`): without it, no scheduler and no run. |
| `run [options]` | Runs the pipeline with these options (no job), passes its output through, then sends one notification, a second one with the news when it published over an earlier version, and exits with the pipeline's code (128 + the signal's number when killed). Exits 78 without running anything when `NTFY_TOKEN` holds no token. |

| Outcome | Topic | Priority |
|---|---|---|
| Published or unchanged: version, counts, new votes, the photos still waiting for a cutout | `lcdg_pipeline-done` | 2 (low) |
| Published or unchanged, but cutouts failed: how many, the first five with their reason | `lcdg_pipeline-done` | 3 |
| Published, old versions not pruned (exit 5) | `lcdg_pipeline-done` | 3 |
| Published or unchanged, but deputies in office have no seat: how many, the first ten | `lcdg_pipeline-done` | 3 |
| Refused by the guards (exit 3): each refusal from `last.json`, the command that publishes the candidate anyway | `lcdg_pipeline-rejected` | 4 (high) |
| Another run holds the lock (exit 4): its holder, the command that frees it | `lcdg_pipeline-locked` | 3 |
| Any other end: failure recorded in `last.json`, exit without a fresh `last.json`, a kill (out of memory when cgroup v2's `memory.events` counted one), with the end of the error output | `lcdg_pipeline-failed` | 4 (high) |
| Published over an earlier version, after the notification above: in French and Markdown, what the version brings over the previous one, read from both versions' files. The new votes by text, most important first (final votes, censure motions, solemn votes, motions, then the deputies who came, left or changed group, then the other texts by number of votes), each with its outcome and, for the first kinds, its figures; the subjects that do not fit in ntfy's 4,095 bytes counted at the end. A vote already in the previous version is not told again, even when its result or positions were corrected, nor one that is gone. Nothing when nothing is new. Claude gets these changes as computed (JSON), the title and this automatic text, with the prompt of `src/scheduled/newsPrompt.ts`, and writes the body, signed « Rédigé par Claude à partir des données de l'Assemblée. », or « … et d'une recherche web. » when it searched. The changes come with what the Assembly's open data says of them (`src/scheduled/context.ts`): who asked for each vote and its legislative dossier, read from the pipeline's cached `scrutins.zip`; each dossier's procedure, who filed it in which office, the accelerated procedure and its readings with their decisions and dates, from `Dossiers_Legislatifs.json.zip`, downloaded for the news alone (11 MB, 60 s at most) and only when a new vote belongs to a dossier; each deputy's start or end of mandate with its official cause, what the newcomer's cause says of the deputy replaced (« élu au Sénat »), and whether a newcomer was the substitute elected with the one leaving, from the cached `acteurs-historique.zip`. Nothing is read when nothing is new. An archive, or a record in it, that cannot be read is logged and left out. Claude searches the web only when `LCDG_NEWS_WEB_SEARCH` is `on`, read once by `src/scheduled/commands.ts`: unset, empty or `off`, it is off, and any other value is reported and leaves it off. Off, the default and production's setting since `server/deploy/docker-compose.yml` does not pass the variable, Claude gets no `web_search` tool, its prompt says nothing of searching or sources, and its request is sent once, never resumed. To turn it on in production, add `LCDG_NEWS_WEB_SEARCH: "on"` to the pipeline's `environment` in `server/deploy/docker-compose.yml`, then deploy; locally, set it for `node src/scheduled/main.ts run`. On, Claude may search the sites `NEWS_SEARCH` names; a paused turn is not resumed once 5 searches are spent. A searched answer is checked against the API's citations (`src/scheduled/sourced.ts`): each sentence drawing on a page names its site by the name `NEWS_SEARCH` gives it, each site named is cited in that sentence, and a sentence citing nothing quotes only words of the facts. Searched or not, search on or off, an answer that names one of these sites without citing it is refused, since without search the site can only come from Claude's memory. A searched answer that fails a check or the rules below, a request refused with search (HTTP 400, for example a site that blocks Anthropic's crawler) or an unfinished turn is asked again without search. What Claude cost (searches, tokens, all attempts) is logged. Changes over 50,000 bytes of JSON are sent counted: articles, amendments and other votes by text and kind, the other votes and the deputies whole; over 50,000 bytes even counted, Claude is not asked. The automatic text goes out instead, signed « Résumé automatique à partir des données de l'Assemblée, sans Claude : » and the cause in a few words (pas de clé, clé refusée, trop de demandes, erreur HTTP 529, API injoignable, pas de réponse à temps, réponse inachevée, réponse inutilisable, trop de nouveautés…), without a key, when the call fails or takes over 180 s, or when the answer is unfinished, empty, over 4,095 bytes once signed, or holds a link, an image, HTML, a code block, a web address, a site's name such as `vie-publique.fr`, or an invisible formatting character | `lcdg_pipeline-news` | 3 |

The pipeline never gets `NTFY_TOKEN` nor `ANTHROPIC_API_KEY`; a failure of Claude is logged without the key. Without a key, the notification of a run that published over an earlier version ends with a line that says so, kept however long the rest. A run's `last.json` counts only when it started after the run did. Once the pipeline has ended, however it ended, a lock that names that very process on this host is deleted: nobody else can hold it. A notification ntfy does not take is tried again after 10 s and 60 s, unless ntfy refuses it (4xx but 429), then logged; the run's exit code stays the pipeline's. News that cannot be read from the versions' files is logged only, after the first notification went out. A body is cut to 4,095 bytes: ntfy's message-size-limit is 4,096, and a body that reaches it is taken for an attachment, which ntfy.kxv.fr refuses.

## Development

```bash
npm run typecheck
npm run lint
npm test
npm run mutate
```

To run the front or the server against a local build, set `LCDG_DATA_ROOT` to the data root itself (`<root>`, not `<root>/v2/<version>/`): both read `v2/current.json`, then the version it names.
