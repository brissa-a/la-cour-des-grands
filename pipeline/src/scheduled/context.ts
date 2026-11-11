import { join } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { type JsonRecord, fieldOf, isRecord, oneOrMany, optionalText, parseJson, record, text } from "../core/json.ts";
import { SOURCES_DIR } from "../core/source.ts";
import { type IsoDate, isoDate } from "../core/types.ts";
import { ACTORS_SOURCE, type ActorId, type DeputyId, LEGISLATURE, actorId } from "../jobs/deputies.ts";
import { VOTES_SOURCE, type VoteId } from "../jobs/votes.ts";
import { reasonOf } from "../publication/publish.ts";
import type { Changes, Member } from "./news.ts";

export const DOSSIERS_URL = "https://data.assemblee-nationale.fr/static/openData/repository/17/loi/dossiers_legislatifs/Dossiers_Legislatifs.json.zip";
const DOSSIERS_TIMEOUT_MS = 60_000;

export type DossierRef = string & { readonly __brand: "DossierRef" };

export function dossierRef(value: string): DossierRef {
  if (!/^DLR5L\d+N\d+$/.test(value)) throw new Error(`Invalid dossier ref: ${value}`);
  // oxlint-disable-next-line typescript/consistent-type-assertions -- brand constructor: the format test above proves a legislative dossier ref
  return value as DossierRef;
}

export type Term = {
  readonly electedOn: IsoDate | null;
  readonly tookOffice: IsoDate;
  readonly startCause: string | null;
  // What the start cause says of the deputy replaced, such as « élu au Sénat ».
  readonly predecessor: string | null;
  readonly leftOffice: IsoDate | null;
  readonly endReason: string | null;
  readonly substitutes: readonly ActorId[];
};

export type VoteContext = { readonly requestedBy: readonly string[]; readonly dossier: DossierRef | null };

export type Initiator = { readonly name: string; readonly role: string | null };

export type Reading = {
  readonly chamber: string | null;
  readonly stage: string;
  readonly decision: string | null;
  readonly decidedOn: IsoDate | null;
  readonly lastStepOn: IsoDate | null;
};

export type Dossier = {
  readonly title: string;
  readonly procedure: string | null;
  readonly initiatedBy: readonly Initiator[];
  readonly accelerated: boolean;
  readonly readings: readonly Reading[];
};

// What the Assembly's open data adds to the published changes, for Claude alone.
export type Context = {
  readonly terms: ReadonlyMap<DeputyId, Term>;
  readonly votes: ReadonlyMap<VoteId, VoteContext>;
  readonly dossiers: ReadonlyMap<DossierRef, Dossier>;
};

export const NO_CONTEXT: Context = { terms: new Map(), votes: new Map(), dossiers: new Map() };

const nonEmpty = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);
const dayOf = (value: unknown): IsoDate | null => {
  const raw = nonEmpty(value);
  return raw === null ? null : isoDate(raw.slice(0, 10));
};

// Several requesters come in one string, separated by carriage returns.
export function requestersOf(raw: string | null): string[] {
  return (raw ?? "")
    .split(/[\r\n]/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "");
}

export function voteContextOf(scrutin: JsonRecord): VoteContext {
  const ref = optionalText(fieldOf(fieldOf(scrutin.objet, "dossierLegislatif"), "dossierRef"), "dossierRef");
  return { requestedBy: requestersOf(optionalText(fieldOf(scrutin.demandeur, "texte"), "demandeur")), dossier: ref === null ? null : dossierRef(ref) };
}

const mandatesOf = (acteur: JsonRecord): JsonRecord[] => oneOrMany(fieldOf(acteur.mandats, "mandat")).filter(isRecord);

export const predecessorOf = (startCause: string | null): string | null => nonEmpty(/remplacement d'un député (.*)/i.exec(String(startCause))?.[1]);

// The latest seat at the Assembly in this legislature: for a newcomer the one starting, for someone leaving the one ending.
export function termOf(acteur: JsonRecord): Term | null {
  const terms = mandatesOf(acteur)
    .filter((m) => m.typeOrgane === "ASSEMBLEE" && m.legislature === LEGISLATURE)
    .map((m): Term => {
      const startCause = nonEmpty(fieldOf(m.election, "causeMandat"));
      return {
        electedOn: dayOf(m.dateDebut),
        tookOffice: isoDate(text(fieldOf(m.mandature, "datePriseFonction"), "datePriseFonction")),
        startCause,
        predecessor: predecessorOf(startCause),
        leftOffice: dayOf(m.dateFin),
        endReason: nonEmpty(fieldOf(m.mandature, "causeFin")),
        substitutes: oneOrMany(fieldOf(m.suppleants, "suppleant")).map((s) => actorId(text(fieldOf(s, "suppleantRef"), "suppleantRef"))),
      };
    });
  return terms.toSorted((a, b) => a.tookOffice.localeCompare(b.tookOffice)).at(-1) ?? null;
}

// Elected as the substitute at the very election that seated the one leaving: no new election seated them.
export const tookOverAsSubstitute = (arrived: DeputyId, arriving: Term, leaving: Term): boolean =>
  leaving.substitutes.includes(arrived) && arriving.electedOn !== null && arriving.electedOn === leaving.electedOn;

function nameOf(acteur: JsonRecord): string {
  const ident = record(fieldOf(acteur.etatCivil, "ident"), "ident");
  return `${text(ident.prenom, "prenom")} ${text(ident.nom, "nom")}`;
}

// The office held when the text was filed, as its initiator's mandate names it.
function roleOf(acteur: JsonRecord, mandateRef: string | null): string | null {
  const mandate = mandatesOf(acteur).find((m) => m.uid === mandateRef);
  if (mandate === undefined) return null;
  if (mandate.typeOrgane === "ASSEMBLEE") return "député";
  return nonEmpty(fieldOf(mandate.infosQualite, "libQualiteSex")) ?? nonEmpty(fieldOf(mandate.infosQualite, "libQualite"));
}

const actsOf = (act: JsonRecord): JsonRecord[] => oneOrMany(fieldOf(act.actesLegislatifs, "acteLegislatif")).filter(isRecord);

function* stepsOf(act: JsonRecord): Generator<JsonRecord> {
  yield act;
  for (const child of actsOf(act)) yield* stepsOf(child);
}

const CHAMBERS: readonly (readonly [string, string])[] = [
  ["AN", "Assemblée nationale"],
  ["SN", "Sénat"],
  ["CMP", "commission mixte paritaire"],
  ["CC", "Conseil constitutionnel"],
];

function readingOf(act: JsonRecord): Reading {
  const code = text(act.codeActe, "codeActe");
  const steps = [...stepsOf(act)];
  const decided = steps.find((step) => nonEmpty(fieldOf(step.statutConclusion, "libelle")) !== null);
  const dates = steps.flatMap((step) => dayOf(step.dateActe) ?? []).toSorted();
  return {
    chamber: CHAMBERS.find(([prefix]) => code.startsWith(prefix))?.[1] ?? null,
    stage: text(fieldOf(act.libelleActe, "nomCanonique"), `${code} nomCanonique`),
    decision: decided === undefined ? null : nonEmpty(fieldOf(decided.statutConclusion, "libelle")),
    decidedOn: decided === undefined ? null : dayOf(decided.dateActe),
    lastStepOn: dates.at(-1) ?? null,
  };
}

type Filed = { readonly actor: ActorId; readonly mandate: string | null };
type DossierDraft = Omit<Dossier, "initiatedBy"> & { readonly initiators: readonly Filed[] };

export function dossierOf(raw: JsonRecord): DossierDraft {
  const acts = actsOf(raw);
  return {
    title: text(fieldOf(raw.titreDossier, "titre"), "titre"),
    procedure: nonEmpty(fieldOf(raw.procedureParlementaire, "libelle")),
    initiators: oneOrMany(fieldOf(fieldOf(raw.initiateur, "acteurs"), "acteur")).map((a) => ({
      actor: actorId(text(fieldOf(a, "acteurRef"), "acteurRef")),
      mandate: nonEmpty(fieldOf(a, "mandatRef")),
    })),
    accelerated: acts.some((act) => [...stepsOf(act)].some((step) => String(step.codeActe).endsWith("-PROCACC"))),
    readings: acts.map(readingOf),
  };
}

export function resolved({ initiators, ...dossier }: DossierDraft, actors: ReadonlyMap<ActorId, JsonRecord>): Dossier {
  const initiatedBy = initiators.flatMap(({ actor, mandate }) => {
    const acteur = actors.get(actor);
    return acteur === undefined ? [] : [{ name: nameOf(acteur), role: roleOf(acteur, mandate) }];
  });
  return { ...dossier, initiatedBy };
}

const json = (id: string): string => `${id}.json`;

const membersOf = ({ deputies }: Changes): Member[] =>
  deputies.flatMap((change) => (change.kind === "replacement" ? [change.arrived, change.left] : change.kind === "group" ? [] : [change.deputy]));

export type SourceReaders = { readonly actors: () => Promise<Uint8Array>; readonly votes: () => Promise<Uint8Array>; readonly dossiers: () => Promise<Uint8Array> };

export type Fetcher = (url: string, init: { readonly signal: AbortSignal }) => Promise<Response>;

// The pipeline's own downloads, as its last run left them, and the dossiers it does not download.
export function sourceReaders(pipelineDir: string, readBytes: (path: string) => Promise<Uint8Array>, fetcher: Fetcher): SourceReaders {
  return {
    actors: () => readBytes(join(pipelineDir, SOURCES_DIR, ACTORS_SOURCE)),
    votes: () => readBytes(join(pipelineDir, SOURCES_DIR, VOTES_SOURCE)),
    dossiers: async () => {
      const response = await fetcher(DOSSIERS_URL, { signal: AbortSignal.timeout(DOSSIERS_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`${DOSSIERS_URL}: HTTP ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    },
  };
}

// Each archive, and each record in it, adds its part, the others standing without it: what cannot be read is only logged.
export async function readContext(changes: Changes, readers: SourceReaders, log: (line: string) => void): Promise<Context> {
  const without = (what: string, error: unknown): void => log(`News context without ${what}: ${reasonOf(error)}`);
  const read = (what: keyof SourceReaders): Promise<Uint8Array | null> =>
    readers[what]().catch((error: unknown) => {
      without(what, error);
      return null;
    });
  const filesOf = (what: keyof SourceReaders, zip: Uint8Array | null, ids: ReadonlySet<string>): Map<string, Uint8Array> => {
    if (zip === null || ids.size === 0) return new Map();
    const baseName = (path: string): string => path.split("/").at(-1) ?? path;
    try {
      const names = new Set([...ids].map(json));
      return new Map(Object.entries(unzipSync(zip, { filter: (file) => names.has(baseName(file.name)) })).map(([path, content]) => [baseName(path), content]));
    } catch (error) {
      without(what, error);
      return new Map();
    }
  };
  const each = <K extends string, V>(what: string, keys: Iterable<K>, valueOf: (key: K) => V | null): Map<K, V> =>
    new Map(
      [...keys].flatMap((key) => {
        try {
          const value = valueOf(key);
          return value === null ? [] : [[key, value] as const];
        } catch (error) {
          without(`${what} ${key}`, error);
          return [];
        }
      }),
    );
  const fileOf = (files: ReadonlyMap<string, Uint8Array>, id: string, field: string): JsonRecord | null => {
    const content = files.get(json(id));
    return content === undefined ? null : record(fieldOf(parseJson(strFromU8(content)), field), field);
  };

  const [actorsZip, votesZip] = await Promise.all([read("actors"), read("votes")]);
  const voteIds = new Set(changes.votes.map((v) => v.id));
  const scrutins = filesOf("votes", votesZip, voteIds);
  const votes = each("vote", voteIds, (id) => {
    const scrutin = fileOf(scrutins, id, "scrutin");
    return scrutin === null ? null : voteContextOf(scrutin);
  });
  const refs = new Set([...votes.values()].flatMap((v) => v.dossier ?? []));
  const dossiersZip = refs.size === 0 ? null : await read("dossiers");
  const dossierFiles = filesOf("dossiers", dossiersZip, refs);
  const drafts = each("dossier", refs, (ref) => {
    const raw = fileOf(dossierFiles, ref, "dossierParlementaire");
    return raw === null ? null : dossierOf(raw);
  });
  const members = membersOf(changes);
  const wanted = new Set<ActorId>([...members.map((m) => m.id), ...[...drafts.values()].flatMap((d) => d.initiators.map((i) => i.actor))]);
  const actorFiles = filesOf("actors", actorsZip, wanted);
  const acteurs = each("actor", wanted, (id) => fileOf(actorFiles, id, "acteur"));
  const terms = each("term of", members.map((m) => m.id), (id) => {
    const acteur = acteurs.get(id);
    return acteur === undefined ? null : termOf(acteur);
  });
  const dossiers = each("initiators of", drafts.keys(), (ref) => {
    const draft = drafts.get(ref);
    return draft === undefined ? null : resolved(draft, acteurs);
  });
  return { terms, votes, dossiers };
}
