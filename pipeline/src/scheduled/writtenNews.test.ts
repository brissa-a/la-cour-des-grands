import assert from "node:assert/strict";
import { test } from "node:test";
import { isoDate } from "../core/types.ts";
import { deputyId } from "../jobs/deputies.ts";
import { voteId } from "../jobs/votes.ts";
import type { Prompt, Writer, Written } from "./claude.ts";
import { type Context, type Term, actorId, dossierRef } from "./context.ts";
import { type Changes, type DeputyChange, type Member, type NewVote, newsOf } from "./news.ts";
import { NEWS_PROMPT, NEWS_SEARCH, searchRules } from "./newsPrompt.ts";
import { MAX_BODY_BYTES } from "./ntfy.ts";
import { BY_CLAUDE, MAX_FACTS_BYTES, countedFacts, factsOf, promptOf, signedByClaude, writtenNews } from "./writtenNews.ts";

const vote = (n: number, title = `l'amendement n° ${n} sur la forêt`, bill: string | null = "projet de loi sur la forêt"): NewVote => ({
  id: voteId(`VTANR5L17V${n}`),
  number: n,
  date: isoDate("2026-11-10"),
  title,
  result: n % 2 === 0 ? "adopted" : "rejected",
  bill,
  scope: "amendment",
});

const CHANGES: Changes = {
  votes: [vote(1), vote(2), { ...vote(3, "l'ensemble du projet de loi sur la forêt (première lecture)"), scope: "whole_text", tally: { for: 300, against: 200, abstain: 7 } }],
  deputies: [{ kind: "group", deputy: { id: deputyId("PA1"), name: "Jeanne Martin", group: "NI", constituency: { department: "Var", number: "7" } }, from: "LIOT" }],
};

const SIGNED_BY_CLAUDE = `\n\n_${BY_CLAUDE}_`;
const signedAutomatic = (cause: string): string => `\n\n_Résumé automatique à partir des données de l'Assemblée, sans Claude : ${cause}._`;

function automaticBody(changes: Changes, cause: string): string {
  const news = newsOf(changes, MAX_BODY_BYTES - Buffer.byteLength(signedAutomatic(cause)));
  assert.ok(news !== null);
  return news.body + signedAutomatic(cause);
}

const USAGE = { searches: 0, inputTokens: 1000, outputTokens: 200 };
const text = (answer: string, usage = USAGE): Promise<Written> => Promise.resolve({ kind: "text", text: answer, usage });

function writing(answer: (prompt: Prompt, signal: AbortSignal) => Promise<Written>) {
  const prompts: Prompt[] = [];
  const logged: string[] = [];
  const writer: Writer = (prompt, signal) => {
    prompts.push(prompt);
    return answer(prompt, signal);
  };
  return { writer, prompts, logged, log: (line: string) => logged.push(line) };
}

test("Claude's answer becomes the body, signed as written by Claude, under the title and topic of the automatic news", async () => {
  const { writer, log, logged } = writing(() => text("\n**Projet de loi sur la forêt** : adopté, 300 pour, 200 contre.\n"));
  const news = await writtenNews(CHANGES, { writer, log });
  const automatic = newsOf(CHANGES);
  assert.ok(news !== null && automatic !== null);
  assert.deepEqual(news, { ...automatic, body: `**Projet de loi sur la forêt** : adopté, 300 pour, 200 contre.${SIGNED_BY_CLAUDE}` });
  assert.deepEqual(logged, ["News written by Claude: 0 web searches, 1000 input and 200 output tokens"]);
});

test("an answer drawing on web searches is signed as such, and what it cost is logged", async () => {
  const { writer, log, logged } = writing(() => text("Adopté.", { searches: 1, inputTokens: 50000, outputTokens: 900 }));
  const news = await writtenNews(CHANGES, { writer, log });
  assert.equal(news?.body, "Adopté.\n\n_Rédigé par Claude à partir des données de l'Assemblée et d'une recherche web._");
  assert.deepEqual(logged, ["News written by Claude: 1 web search, 50000 input and 900 output tokens"]);
});

test("Claude is given the system prompt and, as its only message, the computed changes, the title shown and the automatic text, nothing else", async () => {
  const { writer, prompts, log } = writing(() => text("Texte."));
  await writtenNews(CHANGES, { writer, log });
  const automatic = newsOf(CHANGES);
  assert.ok(automatic !== null);
  assert.deepEqual(prompts, [
    {
      system: NEWS_PROMPT + searchRules(NEWS_SEARCH),
      user: `Faits (JSON) :\n${JSON.stringify(CHANGES)}\n\nTitre déjà affiché : Assemblée : 3 scrutins, 1 changement de groupe\n\nVersion automatique :\n${automatic.body}`,
      search: NEWS_SEARCH,
    },
  ]);
  const [facts = ""] = /^Faits \(JSON\) :\n(.*)$/m.exec(prompts[0]?.user ?? "")?.slice(1) ?? [];
  assert.deepEqual(JSON.parse(facts), JSON.parse(JSON.stringify(CHANGES)));
  assert.deepEqual(promptOf(JSON.stringify(CHANGES), automatic), prompts[0]);
});

const failed = (failure: Extract<Written, { kind: "failed" }>["failure"], reason: string) => (): Promise<Written> => Promise.resolve({ kind: "failed", failure, reason });

function keysOf(json: string): Set<string> {
  const keys = new Set<string>();
  JSON.parse(json, (key, value: unknown) => {
    if (!/^\d*$/.test(key)) keys.add(key);
    return value;
  });
  return keys;
}

const member = (id: string, name: string): Member => ({ id: deputyId(id), name, group: "RN", constituency: { department: "Var", number: "7" } });
const term = (fields: Partial<Term>): Term => ({ electedOn: isoDate("2024-07-07"), tookOffice: isoDate("2024-07-08"), startCause: "élections générales", leftOffice: null, endReason: null, substitutes: [], ...fields });
const DOSSIER = dossierRef("DLR5L17N1");

const CONTEXT: Context = {
  votes: new Map([
    [voteId("VTANR5L17V1"), { requestedBy: ['Président du groupe "Rassemblement National"'], dossier: DOSSIER }],
    [voteId("VTANR5L17V2"), { requestedBy: [], dossier: DOSSIER }],
    [voteId("VTANR5L17V3"), { requestedBy: ["Gouvernement", "Conférence des Présidents"], dossier: null }],
  ]),
  terms: new Map([
    [deputyId("PA2"), term({ tookOffice: isoDate("2026-11-10"), startCause: "élection partielle, remplacement d'un député élu au Sénat" })],
    [deputyId("PA3"), term({ leftOffice: isoDate("2026-11-09"), endReason: "Démission", substitutes: [actorId("PA2")] })],
    [deputyId("PA4"), term({ electedOn: isoDate("2025-10-12"), tookOffice: isoDate("2025-10-13"), startCause: "élection partielle" })],
    [deputyId("PA5"), term({ leftOffice: isoDate("2025-09-01"), endReason: "Décès" })],
    [deputyId("PA6"), term({})],
  ]),
  dossiers: new Map([
    [
      DOSSIER,
      {
        title: "Projet de loi sur la forêt",
        procedure: "Projet de loi ordinaire",
        initiatedBy: [{ name: "Michel Barnier", role: "Premier ministre" }],
        accelerated: true,
        readings: [{ chamber: "Sénat", stage: "1ère lecture", decision: "adopté", decidedOn: isoDate("2025-03-12"), lastStepOn: isoDate("2025-03-12") }],
      },
    ],
    [dossierRef("DLR5L17N2"), { title: "Un texte sans scrutin ici", procedure: null, initiatedBy: [], accelerated: false, readings: [] }],
  ]),
};

const WITH_DEPUTIES: Changes = {
  votes: CHANGES.votes,
  deputies: [
    { kind: "replacement", arrived: member("PA2", "Isabelle Delyon"), left: member("PA3", "Frédéric Boccaletti") },
    { kind: "replacement", arrived: member("PA4", "Jean Durand"), left: member("PA5", "Paul Petit") },
    { kind: "arrival", deputy: member("PA2", "Isabelle Delyon") },
    { kind: "departure", deputy: member("PA3", "Frédéric Boccaletti") },
    { kind: "departure", deputy: member("PA6", "Toujours là") },
    { kind: "group", deputy: member("PA2", "Isabelle Delyon"), from: null },
    { kind: "arrival", deputy: member("PA7", "Sans contexte") },
  ],
};

test("Claude is told what the Assembly's open data adds: who asked for each vote and its dossier, how each seat began or ended, whether the newcomer was the substitute, and each dossier voted on", () => {
  const facts: unknown = JSON.parse(factsOf(WITH_DEPUTIES, CONTEXT) ?? "");
  const [one, two, three] = WITH_DEPUTIES.votes;
  const delyon = { ...member("PA2", "Isabelle Delyon"), took_office: "2026-11-10", start_cause: "élection partielle, remplacement d'un député élu au Sénat" };
  const boccaletti = { ...member("PA3", "Frédéric Boccaletti"), left_office: "2026-11-09", end_reason: "Démission" };
  assert.deepEqual(facts, {
    votes: [
      { ...one, requested_by: ['Président du groupe "Rassemblement National"'], dossier: DOSSIER },
      { ...two, dossier: DOSSIER },
      { ...three, requested_by: ["Gouvernement", "Conférence des Présidents"] },
    ],
    deputies: [
      { kind: "replacement", arrived: delyon, left: boccaletti, substitute: true },
      {
        kind: "replacement",
        arrived: { ...member("PA4", "Jean Durand"), took_office: "2025-10-13", start_cause: "élection partielle" },
        left: { ...member("PA5", "Paul Petit"), left_office: "2025-09-01", end_reason: "Décès" },
        substitute: false,
      },
      { kind: "arrival", deputy: delyon },
      { kind: "departure", deputy: boccaletti },
      { kind: "departure", deputy: member("PA6", "Toujours là") },
      { kind: "group", deputy: member("PA2", "Isabelle Delyon"), from: null },
      { kind: "arrival", deputy: member("PA7", "Sans contexte") },
    ],
    dossiers: [
      {
        id: DOSSIER,
        title: "Projet de loi sur la forêt",
        procedure: "Projet de loi ordinaire",
        initiated_by: [{ name: "Michel Barnier", role: "Premier ministre" }],
        accelerated: true,
        readings: [{ chamber: "Sénat", stage: "1ère lecture", decision: "adopté", decided_on: "2025-03-12", last_step_on: "2025-03-12" }],
      },
    ],
  });
  const unpaired: Changes = {
    votes: [],
    deputies: [
      { kind: "replacement", arrived: member("PA2", "Isabelle Delyon"), left: member("PA7", "Sans contexte") },
      { kind: "replacement", arrived: member("PA7", "Sans contexte"), left: member("PA3", "Frédéric Boccaletti") },
    ],
  };
  assert.deepEqual(JSON.parse(factsOf(unpaired, CONTEXT) ?? ""), {
    votes: [],
    deputies: [
      { kind: "replacement", arrived: delyon, left: member("PA7", "Sans contexte") },
      { kind: "replacement", arrived: member("PA7", "Sans contexte"), left: boccaletti },
    ],
  });
  const undescribed: Context = { ...CONTEXT, dossiers: new Map() };
  assert.doesNotMatch(factsOf(WITH_DEPUTIES, undescribed) ?? "", /"dossiers"/);
});

test("counted votes keep the dossier of their text, and the dossiers of every vote are still described", () => {
  assert.deepEqual(countedFacts(CHANGES, CONTEXT).counted, [{ bill: "projet de loi sur la forêt", scope: "amendment", adopted: 1, rejected: 1, from: "2026-11-10", to: "2026-11-10", dossier: DOSSIER }]);
  const many: Changes = { votes: Array.from({ length: 400 }, (_, i) => vote(i + 1)), deputies: [] };
  const context: Context = { ...CONTEXT, votes: new Map(many.votes.map((v) => [v.id, { requestedBy: ["Présidente de séance"], dossier: DOSSIER }])) };
  const facts: unknown = JSON.parse(factsOf(many, context) ?? "");
  assert.deepEqual(Object.keys(facts ?? {}), ["votes", "counted", "deputies", "dossiers"]);
  assert.match(JSON.stringify(facts), /"counted":\[\{"bill":"projet de loi sur la forêt","scope":"amendment","adopted":200,"rejected":200,"from":"2026-11-10","to":"2026-11-10","dossier":"DLR5L17N1"\}\]/);
});

test("the prompt names every field of the facts Claude is sent, whole or counted, with what the open data adds", () => {
  const jeanne = { id: deputyId("PA1"), name: "Jeanne Martin", group: "NI", constituency: { department: "Var", number: "7" } };
  const changes: Changes = {
    votes: CHANGES.votes,
    deputies: [{ kind: "replacement", arrived: jeanne, left: jeanne }, { kind: "arrival", deputy: jeanne }, { kind: "departure", deputy: jeanne }, { kind: "group", deputy: jeanne, from: null }],
  };
  const sent = new Set([
    ...keysOf(JSON.stringify(changes)),
    ...keysOf(JSON.stringify(countedFacts(changes))),
    ...keysOf(factsOf(WITH_DEPUTIES, CONTEXT) ?? ""),
    ...keysOf(JSON.stringify(countedFacts(CHANGES, CONTEXT))),
  ]);
  assert.ok(sent.has("substitute") && sent.has("last_step_on"));
  assert.deepEqual([...sent].filter((key) => !new RegExp(`\\b${key}\\b`).test(NEWS_PROMPT)), []);
});

test("without web search Claude is told nothing of it; with it, how many searches it has", () => {
  const automatic = newsOf(CHANGES);
  assert.ok(automatic !== null);
  const searching = promptOf("{}", automatic, { maxUses: 3, domains: ["senat.fr"] });
  assert.ok(searching.system.startsWith(NEWS_PROMPT) && searching.system.includes("jusqu'à 3 recherches web"));
  const plain = promptOf("{}", automatic, null);
  assert.deepEqual([plain.system, plain.search], [NEWS_PROMPT, null]);
  assert.doesNotMatch(NEWS_PROMPT, /recherche/i);
});

test("the search domains are bare ASCII host names, as the API requires", () => {
  assert.ok(NEWS_SEARCH.domains.length > 0);
  for (const domain of NEWS_SEARCH.domains) assert.match(domain, /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/, domain);
});

test("Claude refused with web search, its request invalid, is asked once more without it, the cause logged; refused without, it is not asked again", async () => {
  const refusing = (prompt: Prompt): Promise<Written> =>
    prompt.search === null ? text("Sans recherche.") : Promise.resolve({ kind: "failed", failure: { kind: "status", status: 400 }, reason: "400 domains not accessible" });
  const { writer, prompts, log, logged } = writing(refusing);
  const news = await writtenNews(CHANGES, { writer, log });
  assert.equal(news?.body, `Sans recherche.${SIGNED_BY_CLAUDE}`);
  assert.deepEqual(prompts.map((p) => [p.search, p.system === NEWS_PROMPT]), [[NEWS_SEARCH, false], [null, true]]);
  assert.deepEqual(logged, ["News asked again without web search: 400 domains not accessible", "News written by Claude: 0 web searches, 1000 input and 200 output tokens"]);
  for (const [search, failure] of [
    [null, { kind: "status", status: 400 }],
    [NEWS_SEARCH, { kind: "status", status: 401 }],
    [NEWS_SEARCH, { kind: "unfinished" }],
  ] as const) {
    const once = writing(failed(failure, "refused"));
    await writtenNews(CHANGES, { writer: once.writer, log: once.log, search });
    assert.equal(once.prompts.length, 1, JSON.stringify([search, failure]));
  }
});

test("without a key, or when Claude fails, gives no answer in time, or answers nothing usable, the automatic text goes out, its signature saying why in a few words, and the reason is logged", async () => {
  const keyless: string[] = [];
  const noKey = await writtenNews(CHANGES, { writer: null, log: (line) => keyless.push(line) });
  assert.equal(noKey?.body, automaticBody(CHANGES, "pas de clé"));
  assert.deepEqual(keyless, ["News written automatically, Claude's set aside: no ANTHROPIC_API_KEY"]);
  const cases: readonly (readonly [(prompt: Prompt, signal: AbortSignal) => Promise<Written>, string, RegExp])[] = [
    [failed({ kind: "status", status: 401 }, "401 invalid x-api-key [ANTHROPIC_API_KEY]"), "clé refusée", /: 401 invalid x-api-key \[ANTHROPIC_API_KEY\]$/],
    [failed({ kind: "status", status: 403 }, "403 forbidden"), "clé refusée", /: 403 forbidden$/],
    [failed({ kind: "status", status: 402 }, "402 billing"), "problème de facturation", /: 402 billing$/],
    [failed({ kind: "status", status: 429 }, "429 rate limited"), "trop de demandes", /: 429 rate limited$/],
    [failed({ kind: "status", status: 529 }, "529 Overloaded"), "erreur HTTP 529", /: 529 Overloaded$/],
    [failed({ kind: "unreachable" }, "Connection error."), "API injoignable", /: Connection error\.$/],
    [failed({ kind: "unfinished" }, "stopped on max_tokens"), "réponse inachevée", /: stopped on max_tokens$/],
    [() => new Promise<Written>(() => undefined), "pas de réponse à temps", /: gave no answer within 0\.02 s$/],
    [() => Promise.reject(new Error("a bug")), "erreur inattendue", /: a bug$/],
    [() => text(" \n\t "), "réponse inutilisable", /: its answer is empty$/],
    [() => text("\u0000\u0007\u001b\u007f\u0085"), "réponse inutilisable", /: its answer is empty$/],
    [() => text("Texte \ud800 coupé"), "réponse inutilisable", /: its answer is not well-formed text$/],
    [() => text("é".repeat(2100)), "réponse inutilisable", /: its answer takes 4263 bytes signed, over 4095$/],
    [() => text("Voir [le texte](https://example.org)."), "réponse inutilisable", /: its answer holds a link or an image$/],
  ];
  for (const [answer, cause, reason] of cases) {
    const { writer, log, logged } = writing(answer);
    const news = await writtenNews(CHANGES, { writer, log, deadlineMs: 20 });
    assert.equal(news?.body, automaticBody(CHANGES, cause), cause);
    assert.equal(logged.length, 1, cause);
    assert.match(logged[0] ?? "", /^News written automatically, Claude's set aside/, cause);
    assert.match(logged[0] ?? "", reason, cause);
  }
});

test("a writer that outlives the deadline is told to stop", async () => {
  const signals: AbortSignal[] = [];
  const { writer, log } = writing((_, signal) => {
    signals.push(signal);
    return new Promise<Written>(() => undefined);
  });
  await writtenNews(CHANGES, { writer, log, deadlineMs: 10 });
  assert.deepEqual(signals.map((s) => s.aborted), [true]);
});

test("an answer holding a link, an image, HTML, a code block, a web address or an invisible formatting character is refused, plain Markdown kept", () => {
  for (const [answer, what] of [
    ["Voir [le texte](https://example.org).", "a link or an image"],
    ["![](http://example.org/x.png)", "a link or an image"],
    ["Adopté <b>300</b> pour.", "HTML"],
    ["```\nAdopté.", "a code block"],
    ["~~~\nAdopté.", "a code block"],
    ["Sur assemblee-nationale.fr ou https://www.assemblee-nationale.fr", "a web address"],
    ["Adopté\u202E.étpodA", "an invisible formatting character"],
    ["Adopté\u200B.", "an invisible formatting character"],
  ] as const) {
    assert.deepEqual(signedByClaude(answer), { kind: "refused", reason: `its answer holds ${what}` }, answer);
  }
  const plain = "**Projet de loi** : adopté, 300 pour, 200 contre.\n- 4 articles [1er, 5 bis] adoptés (première lecture) ; 2 > 1 _ici_";
  assert.deepEqual(signedByClaude(plain), { kind: "accepted", body: plain + SIGNED_BY_CLAUDE });
});

test("Claude's answer is kept up to 4,095 bytes once signed, counted in bytes, and refused one byte over", () => {
  const room = MAX_BODY_BYTES - Buffer.byteLength(SIGNED_BY_CLAUDE);
  const fits = `${"é".repeat(Math.floor(room / 2))}${room % 2 === 1 ? "a" : ""}`;
  assert.deepEqual(signedByClaude(fits), { kind: "accepted", body: fits + SIGNED_BY_CLAUDE });
  assert.equal(Buffer.byteLength(fits + SIGNED_BY_CLAUDE), MAX_BODY_BYTES);
  assert.equal(signedByClaude(`${fits}a`).kind, "refused");
  assert.equal(room % 4, 0);
  assert.equal(signedByClaude("🏛".repeat(room / 4)).kind, "accepted");
  assert.equal(signedByClaude(`${"🏛".repeat(room / 4)}a`).kind, "refused");
});

test("an answer empty once its control characters and blanks are gone, or holding a lone surrogate, is refused", () => {
  assert.deepEqual(signedByClaude(" \u0000\n\u0007 "), { kind: "refused", reason: "its answer is empty" });
  assert.deepEqual(signedByClaude("Texte \udc00"), { kind: "refused", reason: "its answer is not well-formed text" });
});

test("Claude's answer is sent as plain lines: Windows and old Mac line ends become newlines, control characters go, tabs and newlines stay", () => {
  assert.deepEqual(signedByClaude("Un\r\ndeux\rtrois\u0000\u001b[31m\u0085\tquatre\n"), { kind: "accepted", body: `Un\ndeux\ntrois[31m\tquatre${SIGNED_BY_CLAUDE}` });
});

test("the automatic text, signed whatever the cause, stays within 4,095 bytes however much is new", async () => {
  const many: Changes = {
    votes: Array.from({ length: 3000 }, (_, i) => vote(i + 1, `l'amendement ${i}`, `loi ${i}`)),
    deputies: [],
  };
  for (const [writer, cause] of [
    [null, "pas de clé"],
    [writing(() => assert.fail("Claude asked with too many facts")).writer, "trop de nouveautés"],
  ] as const) {
    const news = await writtenNews(many, { writer, log: () => undefined });
    assert.ok(news !== null);
    assert.ok(Buffer.byteLength(news.body) <= MAX_BODY_BYTES, String(Buffer.byteLength(news.body)));
    assert.ok(Buffer.byteLength(news.body) > MAX_BODY_BYTES - 40, String(Buffer.byteLength(news.body)));
    assert.ok(news.body.endsWith(signedAutomatic(cause)), cause);
    assert.match(news.body, /… et \d+ autres sujets\n\n_Résumé automatique/);
  }
});

test("when nothing is new there is no news, and Claude is not asked", async () => {
  const { writer, prompts, log } = writing(() => text("Texte."));
  assert.equal(await writtenNews({ votes: [], deputies: [] }, { writer, log }), null);
  assert.deepEqual(prompts, []);
});

test("articles, amendments and other votes are counted by text and kind, with their first and last dates; whole texts, censures, solemn votes, motions and deputies stay whole", () => {
  const dated = (v: NewVote, date: string): NewVote => ({ ...v, date: isoDate(date) });
  const whole = CHANGES.votes[2];
  assert.ok(whole !== undefined);
  const changes: Changes = {
    votes: [
      dated(vote(1), "2026-11-10"),
      dated(vote(2), "2026-11-08"),
      dated(vote(4), "2026-11-12"),
      dated(vote(10), "2026-11-09"),
      { ...dated(vote(5), "2026-11-09"), scope: "article" },
      dated(vote(6, "l'amendement n° 6", "projet de loi sur l'eau"), "2026-11-11"),
      dated(vote(7, "la demande de suspension", null), "2026-11-07"),
      { ...dated(vote(8, "la demande de clôture", null), "2026-11-06"), scope: "other" },
      whole,
    ],
    deputies: CHANGES.deputies,
  };
  assert.deepEqual(countedFacts(changes), {
    votes: [whole],
    counted: [
      { bill: "projet de loi sur la forêt", scope: "amendment", adopted: 3, rejected: 1, from: "2026-11-08", to: "2026-11-12" },
      { bill: "projet de loi sur la forêt", scope: "article", adopted: 0, rejected: 1, from: "2026-11-09", to: "2026-11-09" },
      { bill: "projet de loi sur l'eau", scope: "amendment", adopted: 1, rejected: 0, from: "2026-11-11", to: "2026-11-11" },
      { bill: null, scope: "amendment", adopted: 0, rejected: 1, from: "2026-11-07", to: "2026-11-07" },
      { bill: null, scope: "other", adopted: 1, rejected: 0, from: "2026-11-06", to: "2026-11-06" },
    ],
    deputies: CHANGES.deputies,
  });
});

test("Claude is sent the facts whole up to 50,000 bytes, counted beyond, and is not asked at all when even counted they would not fit", async () => {
  const one = (title: string): Changes => ({ votes: [vote(1, title)], deputies: [] });
  const room = MAX_FACTS_BYTES - Buffer.byteLength(JSON.stringify(one("")));
  assert.equal(factsOf(one("a".repeat(room))), JSON.stringify(one("a".repeat(room))));
  assert.equal(factsOf(one("a".repeat(room + 1))), JSON.stringify(countedFacts(one("a".repeat(room + 1)))));
  const many: Changes = { votes: Array.from({ length: 400 }, (_, i) => vote(i + 1)), deputies: [] };
  const { writer, prompts, log } = writing(() => text("Texte."));
  await writtenNews(many, { writer, log });
  assert.ok(Buffer.byteLength(JSON.stringify(many)) > MAX_FACTS_BYTES);
  assert.equal(prompts[0]?.user.split("\n")[1], JSON.stringify(countedFacts(many)));
  const member = (i: number) => ({ id: deputyId(`PA${i}`), name: "Jeanne Martin", group: "NI", constituency: { department: "Var", number: "7" } });
  const crowd: Changes = { votes: [], deputies: Array.from({ length: 1000 }, (_, i): DeputyChange => ({ kind: "replacement", arrived: member(i), left: member(i + 1000) })) };
  const overflowing = writing(() => assert.fail("Claude asked with too many facts"));
  const news = await writtenNews(crowd, { writer: overflowing.writer, log: overflowing.log });
  assert.equal(factsOf(crowd), null);
  assert.equal(news?.body, automaticBody(crowd, "trop de nouveautés"));
  assert.deepEqual(overflowing.logged, ["News written automatically, Claude's set aside: the facts take over 50000 bytes, even counted"]);
});
