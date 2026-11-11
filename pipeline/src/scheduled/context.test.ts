import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, unzipSync, zipSync } from "fflate";
import type { JsonRecord } from "../core/json.ts";
import { isoDate } from "../core/types.ts";
import { type ActorId, type DeputyId, actorId, deputyId } from "../jobs/deputies.ts";
import { voteId } from "../jobs/votes.ts";
import {
  DOSSIERS_URL,
  type Fetcher,
  type SourceReaders,
  type Term,
  dossierOf,
  dossierRef,
  predecessorOf,
  readContext,
  requestersOf,
  resolved,
  sourceReaders,
  termOf,
  tookOverAsSubstitute,
  voteContextOf,
} from "./context.ts";
import type { Changes, Member, NewVote } from "./news.ts";

const seat = (fields: object) => ({ typeOrgane: "ASSEMBLEE", legislature: "17", election: { causeMandat: "élections générales" }, ...fields });

const BOCCALETTI = {
  uid: { "#text": "PA796042" },
  etatCivil: { ident: { civ: "M.", prenom: "Frédéric", nom: "Boccaletti" } },
  mandats: {
    mandat: [
      seat({ legislature: "16", dateDebut: "2022-06-19", dateFin: "2024-06-09", mandature: { datePriseFonction: "2022-06-22", causeFin: "Fin de législature" } }),
      seat({
        uid: "PM1",
        dateDebut: "2024-07-07",
        dateFin: "2026-11-09",
        mandature: { datePriseFonction: "2024-07-08", causeFin: "Démission pour cause d’incompatibilité" },
        suppleants: { suppleant: { suppleantRef: "PA796046" } },
      }),
      { typeOrgane: "GP", legislature: "17", dateDebut: "2024-07-09", mandature: { datePriseFonction: "2026-11-01" } },
      null,
    ],
  },
};

const DELYON = {
  uid: { "#text": "PA796046" },
  etatCivil: { ident: { civ: "Mme", prenom: "Isabelle", nom: "Delyon" } },
  mandats: {
    mandat: seat({
      dateDebut: "2024-07-07",
      dateFin: null,
      election: { causeMandat: " élection partielle, remplacement d'un député élu au Sénat " },
      mandature: { datePriseFonction: "2026-11-10", causeFin: "  " },
    }),
  },
};

const BARNIER = {
  uid: { "#text": "PA368" },
  etatCivil: { ident: { civ: "M.", prenom: "Michel", nom: "Barnier" } },
  mandats: { mandat: [{ uid: "PM847741", typeOrgane: "MINISTERE", infosQualite: { libQualite: "Premier ministre", libQualiteSex: "Première ministre" } }] },
};

const act = (codeActe: string, fields: object = {}, children: readonly object[] = []) => ({
  codeActe,
  libelleActe: { nomCanonique: `étape ${codeActe}` },
  ...fields,
  actesLegislatifs: children.length === 0 ? null : { acteLegislatif: children.length === 1 ? children[0] : children },
});

const CYBER = {
  uid: "DLR5L17N50731",
  titreDossier: { titre: "Projet de loi relatif à la cybersécurité" },
  procedureParlementaire: { libelle: "Projet de loi ordinaire" },
  initiateur: { acteurs: { acteur: [{ acteurRef: "PA368", mandatRef: "PM847741" }, { acteurRef: "PA1", mandatRef: "PM9" }] } },
  actesLegislatifs: {
    acteLegislatif: [
      act("SN1", {}, [
        act("SN1-DEPOT", { dateActe: "2024-10-15T00:00:00.000+02:00" }),
        act("SN1-PROCACC", { dateActe: "2024-10-15T00:00:00.000+02:00" }),
        act("SN1-DEBATS", {}, [act("SN1-DEBATS-SEANCE", { dateActe: "2025-03-11T00:00:00.000+01:00" }), act("SN1-DEBATS-DEC", { dateActe: "2025-03-12T00:00:00.000+01:00", statutConclusion: { libelle: "adopté" } })]),
      ]),
      act("AN1", {}, [act("AN1-DEPOT", { dateActe: "2025-03-13T00:00:00.000+01:00" }), act("AN1-DEBATS", {}, [act("AN1-DEBATS-SEANCE", { dateActe: "2026-11-10T00:00:00.000+01:00" })])]),
      act("CMP", {}, [act("CMP-DEC", { dateActe: "2026-12-01T00:00:00.000+01:00", statutConclusion: { libelle: "Accord" } })]),
      act("CC", {}, [act("CC-SAISIE-AN", { dateActe: "2026-12-05T00:00:00.000+01:00" }), act("CC-CONCLUSION", { dateActe: "2026-12-18T00:00:00.000+01:00", statutConclusion: { libelle: "Conforme" } })]),
      act("PROM", {}, [act("PROM-PUB", { dateActe: "2026-12-20T00:00:00.000+01:00" })]),
      null,
    ],
  },
};

const member = (id: string, name: string): Member => ({ id: deputyId(id), name, group: "RN", constituency: { department: "Var", number: "7" } });
const vote = (n: number): NewVote => ({ id: voteId(`VTANR5L17V${n}`), number: n, date: isoDate("2026-11-09"), title: "l'amendement", result: "adopted", bill: "projet de loi", scope: "amendment" });

const MINISTER = {
  etatCivil: { ident: { prenom: "Paul", nom: "Ministre" } },
  mandats: {
    mandat: [
      seat({ dateDebut: "2024-07-07", mandature: { datePriseFonction: "2025-01-14", causeFin: null }, election: { causeMandat: "reprise de l'exercice du mandat d'un ancien membre du Gouvernement" } }),
      seat({ dateDebut: "2024-07-07", dateFin: "2024-10-21", mandature: { datePriseFonction: "2024-07-08", causeFin: "Nomination comme membre du Gouvernement" } }),
    ],
  },
};

const CHANGES: Changes = {
  votes: [vote(9760), vote(9761), vote(9762), vote(9763)],
  deputies: [
    { kind: "replacement", arrived: member("PA796046", "Isabelle Delyon"), left: member("PA796042", "Frédéric Boccaletti") },
    { kind: "group", deputy: member("PA5", "Jeanne Martin"), from: null },
    { kind: "arrival", deputy: member("PA8", "Paul Ministre") },
  ],
};

const zipped = (files: Readonly<Record<string, unknown>>): Uint8Array => zipSync(Object.fromEntries(Object.entries(files).map(([name, json]) => [name, strToU8(JSON.stringify(json))])));

const ACTORS = zipped({
  "json/acteur/PA796042.json": { acteur: BOCCALETTI },
  "json/acteur/PA796046.json": { acteur: DELYON },
  "json/acteur/PA368.json": { acteur: BARNIER },
  "json/acteur/PA5.json": { acteur: DELYON },
  "json/acteur/PA8.json": { acteur: MINISTER },
});
const VOTES = zipped({
  "json/VTANR5L17V9760.json": { scrutin: { demandeur: { texte: 'Président du groupe "Rassemblement National"' }, objet: { dossierLegislatif: { dossierRef: "DLR5L17N50731" } } } },
  "json/VTANR5L17V9761.json": { scrutin: { demandeur: null, objet: { dossierLegislatif: null } } },
  "json/VTANR5L17V9762.json": { scrutin: { demandeur: null, objet: { dossierLegislatif: { dossierRef: "DLR5L17N99999" } } } },
  "json/VTANR5L17V1.json": { scrutin: "not a vote this version brings" },
});
const DOSSIERS = zipped({ "json/dossierParlementaire/DLR5L17N50731.json": { dossierParlementaire: CYBER }, "json/document/PRJLANR5L17B1112.json": { document: {} } });
// An archive whose other files would fail to inflate: only reading none but the files wanted gets through it.
function unzippable(good: Uint8Array): Uint8Array {
  const zip = zipSync({ ...unzipSync(good), "json/other.json": [strToU8("x".repeat(5000)), { level: 9 }] });
  const at = Buffer.from(zip).indexOf("json/other.json") + "json/other.json".length;
  zip.set([0xff, 0xff], at);
  assert.throws(() => unzipSync(zip), /invalid block type/);
  return zip;
}

test("the requesters of a vote, given as one text separated by carriage returns, are read one by one", () => {
  assert.deepEqual(requestersOf('Présidente du groupe "Rassemblement National"\rPrésident du groupe  "Socialistes et apparentés"\r\n'), [
    'Présidente du groupe "Rassemblement National"',
    'Président du groupe "Socialistes et apparentés"',
  ]);
  assert.deepEqual(requestersOf("Présidente de séance"), ["Présidente de séance"]);
  assert.deepEqual(requestersOf(null), []);
  assert.deepEqual(requestersOf(" \r "), []);
});

test("a vote's context is who asked for it and the legislative dossier it belongs to, when the Assembly names one", () => {
  assert.deepEqual(voteContextOf({ demandeur: { texte: "Gouvernement\rCommission" }, objet: { dossierLegislatif: { libelle: "Projet de loi", dossierRef: "DLR5L17N50731" } } }), {
    requestedBy: ["Gouvernement", "Commission"],
    dossier: "DLR5L17N50731",
  });
  assert.deepEqual(voteContextOf({ demandeur: null, objet: { dossierLegislatif: null } }), { requestedBy: [], dossier: null });
  for (const ref of ["PRJLANR5L17B1112", "xDLR5L17N50731", "DLR5L17N50731x"]) {
    assert.throws(() => voteContextOf({ objet: { dossierLegislatif: { dossierRef: ref } } }), new RegExp(`Invalid dossier ref: ${ref}`));
  }
});

test("a deputy's term is their latest seat at the Assembly in this legislature, with its election, start and end, their official causes and its substitutes", () => {
  assert.deepEqual(termOf(BOCCALETTI), {
    electedOn: "2024-07-07",
    tookOffice: "2024-07-08",
    startCause: "élections générales",
    predecessor: null,
    leftOffice: "2026-11-09",
    endReason: "Démission pour cause d’incompatibilité",
    substitutes: ["PA796046"],
  });
  assert.deepEqual(termOf(DELYON), {
    electedOn: "2024-07-07",
    tookOffice: "2026-11-10",
    startCause: "élection partielle, remplacement d'un député élu au Sénat",
    predecessor: "élu au Sénat",
    leftOffice: null,
    endReason: null,
    substitutes: [],
  });
  assert.deepEqual(termOf(MINISTER), {
    electedOn: "2024-07-07",
    tookOffice: "2025-01-14",
    startCause: "reprise de l'exercice du mandat d'un ancien membre du Gouvernement",
    predecessor: null,
    leftOffice: null,
    endReason: null,
    substitutes: [],
  });
  assert.equal(termOf(BARNIER), null);
  assert.equal(termOf({ mandats: { mandat: seat({ legislature: "16", mandature: { datePriseFonction: "2022-06-22" } }) } }), null);
  assert.equal(termOf({}), null);
  for (const ref of ["PM1", "xPA1", "PA1x"]) {
    assert.throws(() => termOf({ mandats: { mandat: seat({ mandature: { datePriseFonction: "2024-07-08" }, suppleants: { suppleant: { suppleantRef: ref } } }) } }), new RegExp(`Invalid actor id: ${ref}`));
  }
});

test("what a start cause says of the deputy replaced is all it says after « remplacement d'un député »", () => {
  for (const [cause, predecessor] of [
    ["remplacement d'un député nommé au Gouvernement", "nommé au Gouvernement"],
    ["élection partielle, remplacement d'un député élu au Sénat", "élu au Sénat"],
    ["élection partielle, en remplacement d'un député décédé et sans suppléant", "décédé et sans suppléant"],
    ["Remplacement d'un député décédé ", "décédé"],
    ["remplacement d'un député ", null],
    ["élection partielle, suite à l'annulation de l'élection d'un député", null],
    ["élections générales", null],
    [null, null],
  ] as const) {
    assert.equal(predecessorOf(cause), predecessor, String(cause));
  }
});

test("a deputy's id stands for an actor's, never the other way round", () => {
  const actor: ActorId = deputyId("PA2");
  // @ts-expect-error an actor need not be a deputy
  const deputy: DeputyId = actorId("PA2");
  assert.equal(actor, deputy);
});

test("a newcomer took over as the substitute only when elected as such at the very election that seated the one leaving", () => {
  const leaving: Term = { electedOn: isoDate("2024-07-07"), tookOffice: isoDate("2024-07-08"), startCause: null, predecessor: null, leftOffice: isoDate("2026-11-09"), endReason: null, substitutes: [actorId("PA2")] };
  const arriving: Term = { electedOn: isoDate("2024-07-07"), tookOffice: isoDate("2026-11-10"), startCause: null, predecessor: null, leftOffice: null, endReason: null, substitutes: [] };
  assert.equal(tookOverAsSubstitute(deputyId("PA2"), arriving, leaving), true);
  assert.equal(tookOverAsSubstitute(deputyId("PA3"), arriving, leaving), false);
  assert.equal(tookOverAsSubstitute(deputyId("PA2"), { ...arriving, electedOn: isoDate("2025-10-12") }, leaving), false);
  assert.equal(tookOverAsSubstitute(deputyId("PA2"), { ...arriving, electedOn: null }, { ...leaving, electedOn: null }), false);
});

test("a dossier tells its procedure, who filed it in which office, whether the procedure is accelerated, and each reading with its chamber, decision and dates", () => {
  const actors = new Map<ActorId, JsonRecord>([
    [actorId("PA368"), BARNIER],
    [actorId("PA1"), { etatCivil: { ident: { prenom: "Jeanne", nom: "Martin" } }, mandats: { mandat: { uid: "PM2", typeOrgane: "ASSEMBLEE" } } }],
  ]);
  assert.deepEqual(resolved(dossierOf(CYBER), actors), {
    title: "Projet de loi relatif à la cybersécurité",
    procedure: "Projet de loi ordinaire",
    initiatedBy: [
      { name: "Michel Barnier", role: "Première ministre" },
      { name: "Jeanne Martin", role: null },
    ],
    accelerated: true,
    readings: [
      { chamber: "Sénat", stage: "étape SN1", decision: "adopté", decidedOn: "2025-03-12", lastStepOn: "2025-03-12" },
      { chamber: "Assemblée nationale", stage: "étape AN1", decision: null, decidedOn: null, lastStepOn: "2026-11-10" },
      { chamber: "commission mixte paritaire", stage: "étape CMP", decision: "Accord", decidedOn: "2026-12-01", lastStepOn: "2026-12-01" },
      { chamber: "Conseil constitutionnel", stage: "étape CC", decision: "Conforme", decidedOn: "2026-12-18", lastStepOn: "2026-12-18" },
      { chamber: null, stage: "étape PROM", decision: null, decidedOn: null, lastStepOn: "2026-12-20" },
    ],
  });
  const unsexed = new Map<ActorId, JsonRecord>([[actorId("PA368"), { ...BARNIER, mandats: { mandat: { uid: "PM847741", typeOrgane: "MINISTERE", infosQualite: { libQualite: "Premier ministre" } } } }]]);
  assert.deepEqual(resolved(dossierOf(CYBER), unsexed).initiatedBy, [{ name: "Michel Barnier", role: "Premier ministre" }]);
  assert.throws(() => resolved(dossierOf(CYBER), new Map([[actorId("PA368"), {}]])), /^Error: ident is not an object$/);
  assert.throws(() => resolved(dossierOf(CYBER), new Map([[actorId("PA368"), { etatCivil: { ident: { nom: "Barnier" } } }]])), /^Error: prenom is not a string$/);
  assert.throws(() => dossierOf({ ...CYBER, initiateur: { acteurs: { acteur: { mandatRef: "PM1" } } } }), /^Error: acteurRef is not a string$/);
  const deputyFiled = { ...CYBER, initiateur: { acteurs: { acteur: { acteurRef: "PA1", mandatRef: "PM2" } } } };
  assert.deepEqual(resolved(dossierOf(deputyFiled), actors).initiatedBy, [{ name: "Jeanne Martin", role: "député" }]);
  const ordinary = { ...CYBER, procedureParlementaire: null, initiateur: null, actesLegislatifs: { acteLegislatif: act("AN1", {}, [act("AN1-DEPOT")]) } };
  assert.deepEqual(resolved(dossierOf(ordinary), actors), {
    title: "Projet de loi relatif à la cybersécurité",
    procedure: null,
    initiatedBy: [],
    accelerated: false,
    readings: [{ chamber: "Assemblée nationale", stage: "étape AN1", decision: null, decidedOn: null, lastStepOn: null }],
  });
});

type Archive = Uint8Array | Error;

async function contextFrom(changes: Changes, archives: { readonly actors?: Archive; readonly votes?: Archive; readonly dossiers?: Archive }) {
  const read: string[] = [];
  const logged: string[] = [];
  const reader = (what: keyof SourceReaders) => (): Promise<Uint8Array> => {
    read.push(what);
    const archive = archives[what] ?? new Error(`no ${what}`);
    return archive instanceof Error ? Promise.reject(archive) : Promise.resolve(archive);
  };
  const context = await readContext(changes, { actors: reader("actors"), votes: reader("votes"), dossiers: reader("dossiers") }, (line) => logged.push(line));
  return { context, logged, read };
}

test("the context of a version is read from the three archives, only the files of what it brings", async () => {
  const { context, logged } = await contextFrom(CHANGES, { actors: ACTORS, votes: VOTES, dossiers: DOSSIERS });
  assert.deepEqual(logged, []);
  assert.deepEqual([...context.votes], [
    ["VTANR5L17V9760", { requestedBy: ['Président du groupe "Rassemblement National"'], dossier: "DLR5L17N50731" }],
    ["VTANR5L17V9761", { requestedBy: [], dossier: null }],
    ["VTANR5L17V9762", { requestedBy: [], dossier: "DLR5L17N99999" }],
  ]);
  assert.deepEqual([...context.terms.keys()], ["PA796046", "PA796042", "PA8"]);
  assert.equal(context.terms.get(deputyId("PA8"))?.tookOffice, "2025-01-14");
  assert.equal(context.terms.get(deputyId("PA796042"))?.endReason, "Démission pour cause d’incompatibilité");
  assert.deepEqual([...context.dossiers.keys()], ["DLR5L17N50731"]);
  assert.deepEqual(context.dossiers.get(dossierRef("DLR5L17N50731"))?.initiatedBy, [{ name: "Michel Barnier", role: "Première ministre" }]);
});

test("files other than those of what the version brings are never read", async () => {
  const { context, logged } = await contextFrom(CHANGES, { actors: unzippable(ACTORS), votes: unzippable(VOTES), dossiers: unzippable(DOSSIERS) });
  assert.deepEqual([logged, context.votes.size, context.dossiers.size, context.terms.size], [[], 3, 1, 3]);
});

test("the dossiers are fetched only when a new vote belongs to one, and nothing is read for a version that brings nothing", async () => {
  const noDossier: Changes = { votes: [vote(9761)], deputies: [] };
  assert.deepEqual((await contextFrom(noDossier, { actors: ACTORS, votes: VOTES, dossiers: DOSSIERS })).read.toSorted(), ["actors", "votes"]);
  assert.deepEqual((await contextFrom({ votes: [vote(9760)], deputies: [] }, { actors: ACTORS, votes: VOTES, dossiers: DOSSIERS })).read.toSorted(), ["actors", "dossiers", "votes"]);
  const nothing = await contextFrom({ votes: [], deputies: [] }, { actors: strToU8("not a zip"), votes: strToU8("not a zip") });
  assert.deepEqual([nothing.logged, nothing.context.terms.size], [[], 0]);
});

test("an archive missing or unreadable leaves out only what it gives, and says so", async () => {
  const withoutVotes = await contextFrom(CHANGES, { actors: ACTORS, dossiers: DOSSIERS });
  assert.deepEqual([withoutVotes.context.votes.size, withoutVotes.context.dossiers.size, withoutVotes.context.terms.size, withoutVotes.logged], [0, 0, 3, ["News context without votes: no votes"]]);
  const withoutDossiers = await contextFrom(CHANGES, { actors: ACTORS, votes: VOTES });
  assert.deepEqual([withoutDossiers.context.votes.size, withoutDossiers.context.dossiers.size, withoutDossiers.logged], [3, 0, ["News context without dossiers: no dossiers"]]);
  const broken = await contextFrom(CHANGES, { actors: strToU8("not a zip"), votes: VOTES, dossiers: DOSSIERS });
  assert.deepEqual([broken.context.votes.size, broken.context.terms.size, broken.context.dossiers.get(dossierRef("DLR5L17N50731"))?.initiatedBy], [3, 0, []]);
  assert.equal(broken.logged.length, 1);
  assert.match(broken.logged[0] ?? "", /^News context without actors: /);
  const garbled = await contextFrom(CHANGES, { actors: ACTORS, votes: strToU8("not a zip"), dossiers: strToU8("not a zip") });
  assert.deepEqual([garbled.context.terms.size, garbled.logged.map((line) => line.split(":")[0])], [3, ["News context without votes"]]);
  const noDossiers = await contextFrom(CHANGES, { actors: ACTORS, votes: VOTES, dossiers: strToU8("not a zip") });
  assert.deepEqual(noDossiers.logged.map((line) => line.split(":")[0]), ["News context without dossiers"]);
});

test("a record that cannot be read leaves out only itself, the others kept, and the log says which and why", async () => {
  const two: Changes = { votes: [vote(9760), vote(9763), vote(9764)], deputies: [...CHANGES.deputies, { kind: "arrival", deputy: member("PA9", "Sans prise de fonction") }, { kind: "arrival", deputy: member("PA10", "Mauvais suppléant") }, { kind: "arrival", deputy: member("PA11", "Pas un acteur") }] };
  const votes = zipped({
    "json/VTANR5L17V9760.json": { scrutin: { demandeur: { texte: "Gouvernement" }, objet: { dossierLegislatif: { dossierRef: "DLR5L17N50731" } } } },
    "json/VTANR5L17V9763.json": { scrutin: { demandeur: { texte: 7 }, objet: { dossierLegislatif: { dossierRef: "DLR5L17N2" } } } },
    "json/VTANR5L17V9764.json": { scrutin: { objet: { dossierLegislatif: { dossierRef: 9 } } } },
  });
  const actors = zipped({
    "json/acteur/PA796042.json": { acteur: BOCCALETTI },
    "json/acteur/PA796046.json": { acteur: DELYON },
    "json/acteur/PA368.json": { acteur: { etatCivil: { ident: { prenom: "Michel" } } } },
    "json/acteur/PA8.json": { acteur: MINISTER },
    "json/acteur/PA9.json": { acteur: { mandats: { mandat: seat({ mandature: {} }) } } },
    "json/acteur/PA10.json": { acteur: { mandats: { mandat: seat({ mandature: { datePriseFonction: "2024-07-08" }, suppleants: { suppleant: { suppleantRef: null } } }) } } },
    "json/acteur/PA11.json": { notAnActeur: true },
  });
  const { context, logged } = await contextFrom(two, { actors, votes, dossiers: DOSSIERS });
  assert.deepEqual(logged, [
    "News context without vote VTANR5L17V9763: demandeur is not a string",
    "News context without vote VTANR5L17V9764: dossierRef is not a string",
    "News context without actor PA11: acteur is not an object",
    "News context without term of PA9: datePriseFonction is not a string",
    "News context without term of PA10: suppleantRef is not a string",
    "News context without initiators of DLR5L17N50731: nom is not a string",
  ]);
  assert.deepEqual([[...context.votes.keys()], [...context.terms.keys()], [...context.dossiers.keys()]], [["VTANR5L17V9760"], ["PA796046", "PA796042", "PA8"], []]);
  const dossiers = zipped({
    "json/dossierParlementaire/DLR5L17N50731.json": { dossierParlementaire: { ...CYBER, titreDossier: {} } },
    "json/dossierParlementaire/DLR5L17N2.json": { dossierParlementaire: { ...CYBER, initiateur: { acteurs: { acteur: { acteurRef: "x" } } } } },
    "json/dossierParlementaire/DLR5L17N3.json": { dossierParlementaire: { ...CYBER, actesLegislatifs: { acteLegislatif: act("AN1", { libelleActe: {} }) } } },
    "json/dossierParlementaire/DLR5L17N4.json": { dossierParlementaire: { ...CYBER, actesLegislatifs: { acteLegislatif: { libelleActe: { nomCanonique: "x" } } } } },
    "json/dossierParlementaire/DLR5L17N5.json": "not a dossier",
    "json/dossierParlementaire/DLR5L17N6.json": { dossierParlementaire: CYBER },
  });
  const scrutins = zipped(Object.fromEntries([2, 3, 4, 5, 6, 50731].map((n, i) => [`json/VTANR5L17V${i + 1}.json`, { scrutin: { objet: { dossierLegislatif: { dossierRef: `DLR5L17N${n}` } } } }])));
  const many: Changes = { votes: [1, 2, 3, 4, 5, 6].map(vote), deputies: [] };
  const read = await contextFrom(many, { actors: ACTORS, votes: scrutins, dossiers });
  assert.deepEqual(read.logged, [
    "News context without dossier DLR5L17N2: Invalid actor id: x",
    "News context without dossier DLR5L17N3: AN1 nomCanonique is not a string",
    "News context without dossier DLR5L17N4: codeActe is not a string",
    "News context without dossier DLR5L17N5: dossierParlementaire is not an object",
    "News context without dossier DLR5L17N50731: titre is not a string",
  ]);
  assert.deepEqual([...read.context.dossiers.keys()], ["DLR5L17N6"]);
  const unparsable = zipSync({ "json/VTANR5L17V9760.json": strToU8("{"), "json/VTANR5L17V9761.json": strToU8(JSON.stringify({ scrutin: { objet: null } })) });
  const halfRead = await contextFrom({ votes: [vote(9760), vote(9761)], deputies: [] }, { votes: unparsable });
  assert.deepEqual([halfRead.logged.length, halfRead.logged[1]?.startsWith("News context without vote VTANR5L17V9760: "), [...halfRead.context.votes.keys()]], [2, true, ["VTANR5L17V9761"]]);
});

test("the archives the pipeline downloaded are read from its cache, the dossiers fetched from the Assembly with a time limit, and one failing to be read is logged as missing", async () => {
  const read: string[] = [];
  const fetched: string[] = [];
  const signals: AbortSignal[] = [];
  const fetcher: Fetcher = (url, { signal }) => {
    fetched.push(url);
    signals.push(signal);
    return Promise.resolve(new Response(new Uint8Array(DOSSIERS)));
  };
  const readers = sourceReaders("/app/pipeline", (path) => {
    read.push(path);
    return path.endsWith("/scrutins.zip") ? Promise.resolve(VOTES) : Promise.reject(new Error(`ENOENT: ${path}`));
  }, fetcher);
  const logged: string[] = [];
  const context = await readContext(CHANGES, readers, (line) => logged.push(line));
  assert.deepEqual(read.toSorted(), ["/app/pipeline/cache/sources/acteurs-historique.zip", "/app/pipeline/cache/sources/scrutins.zip"]);
  assert.deepEqual(fetched, ["https://data.assemblee-nationale.fr/static/openData/repository/17/loi/dossiers_legislatifs/Dossiers_Legislatifs.json.zip"]);
  assert.equal(signals[0]?.aborted, false);
  assert.deepEqual(logged, ["News context without actors: ENOENT: /app/pipeline/cache/sources/acteurs-historique.zip"]);
  assert.deepEqual([context.votes.size, context.dossiers.size, context.terms.size], [3, 1, 0]);
  const refused: SourceReaders = { ...readers, dossiers: sourceReaders("/app", () => Promise.resolve(VOTES), () => Promise.resolve(new Response("", { status: 503 }))).dossiers };
  const without: string[] = [];
  await readContext(CHANGES, refused, (line) => without.push(line));
  assert.ok(without.includes(`News context without dossiers: ${DOSSIERS_URL}: HTTP 503`), without.join("\n"));
});
