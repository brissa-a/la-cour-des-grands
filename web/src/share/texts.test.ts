import assert from "node:assert/strict"
import { test } from "node:test"
import { loadShareData } from "./data.ts"
import { FILES, readerOf } from "./fixture.test.ts"
import { parseShared } from "./query.ts"
import type { LegendValue, SideLegend } from "../layout/sideLegend.ts"
import { DESCRIPTION_LIMIT, metaTexts, type TextData } from "./texts.ts"

const DATA = await loadShareData(readerOf(FILES))

function textsOf(search: string, data = DATA, legend: SideLegend | null = null) {
  const params = new URLSearchParams(search)
  return metaTexts(parseShared(name => params.get(name), data), data, legend)
}

test("a vote's link is titled by the vote, described by its result, kind, day and the view, and its image alt adds the deputy's ring", () => {
  assert.deepEqual(textsOf("?vote=VTANR5L17V1&deputy=PA720892"), {
    title: "Mathilde Panot · La motion de censure déposée par M. Boris Vallaud, Mme Mathilde Panot et 188 de leurs collègues.",
    description: "Rejeté · Motion de censure du 8 octobre 2024 · Vote n° 1 en couleur · Siège en hémicycle",
    imageAlt:
      "Vote n° 1 en couleur · Siège en hémicycle · La motion de censure déposée par M. Boris Vallaud, Mme Mathilde Panot et 188 de leurs collègues. · Motion de censure du 8 octobre 2024 · Rejeté · Un cercle désigne Mathilde Panot",
  })
  assert.deepEqual(textsOf("?vote=VTANR5L17V242&chart=vote&color=deputies/init.csv:age").description, "Adopté · Scrutin public ordinaire du 4 novembre 2024 · Âge en couleur · Vote n° 242 en colonnes")
})

test("a link without a vote is titled by its colour and layout features and dated by the data", () => {
  assert.deepEqual(textsOf("?color=deputies/init.csv:age&chart=deputies/init.csv:group"), {
    title: "Âge en couleur · Groupe politique en colonnes",
    description: "Les députés de l'Assemblée nationale · Données au 10 octobre 2026",
    imageAlt: "Âge en couleur · Groupe politique en colonnes · Données au 10 octobre 2026",
  })
  assert.deepEqual(textsOf("?deputy=PA720614", { ...DATA, generated: null }), {
    title: "Marine Le Pen · Groupe politique en couleur · Siège en hémicycle",
    description: "Les députés de l'Assemblée nationale",
    imageAlt: "Groupe politique en couleur · Siège en hémicycle · Un cercle désigne Marine Le Pen",
  })
})

test("a scrutin the data does not list is named as any vote, without a vote day or result", () => {
  assert.deepEqual(textsOf("?vote=VTANR5L17V999999"), {
    title: "Vote sur un scrutin en couleur · Siège en hémicycle",
    description: "Les députés de l'Assemblée nationale · Données au 10 octobre 2026",
    imageAlt: "Vote sur un scrutin en couleur · Siège en hémicycle · Données au 10 octobre 2026",
  })
})

test("a link's image alt rings a deputy only when the view draws them: not one in office without a seat yet, not one who no longer sits, not a predecessor in a vote while his successor has no seat yet, but one in a vote at his successor's seat", () => {
  assert.deepEqual(textsOf("?deputy=PA796046", { ...DATA, generated: null }), {
    title: "Isabelle Delyon · Groupe politique en couleur · Siège en hémicycle",
    description: "Les députés de l'Assemblée nationale",
    imageAlt: "Groupe politique en couleur · Siège en hémicycle",
  })
  assert.equal(textsOf("?deputy=PA796042", { ...DATA, generated: null }).imageAlt, "Groupe politique en couleur · Siège en hémicycle")
  assert.equal(
    textsOf("?vote=VTANR5L17V1&deputy=PA796042").imageAlt,
    "Vote n° 1 en couleur · Siège en hémicycle · La motion de censure déposée par M. Boris Vallaud, Mme Mathilde Panot et 188 de leurs collègues. · Motion de censure du 8 octobre 2024 · Rejeté",
  )
  assert.equal(textsOf("?deputy=PA1327", { ...DATA, generated: null }).imageAlt, "Groupe politique en couleur · Siège en hémicycle")
  assert.match(textsOf("?vote=VTANR5L17V1&deputy=PA1327").imageAlt, / · Un cercle désigne Nicolas Forissier$/)
})

test("a link's image alt leaves the ring out when the version's seats or mandates do not read, since it cannot tell whether the view draws the deputy", async () => {
  const withoutSeats = Object.fromEntries(Object.entries(FILES).filter(([path]) => path !== "seats/hemicycle.csv"))
  const badMandate = { ...FILES, "deputies/init.csv": (FILES["deputies/init.csv"] ?? "").replace("2024-07-08/2026-11-09", "2026-11-09/2024-07-01") }
  for (const files of [withoutSeats, badMandate]) {
    const data = await loadShareData(readerOf(files))
    assert.equal(textsOf("?deputy=PA720614", data).imageAlt, "Groupe politique en couleur · Siège en hémicycle · Données au 10 octobre 2026")
    assert.equal(
      textsOf("?vote=VTANR5L17V1&deputy=PA720892", data).imageAlt,
      "Vote n° 1 en couleur · Siège en hémicycle · La motion de censure déposée par M. Boris Vallaud, Mme Mathilde Panot et 188 de leurs collègues. · Motion de censure du 8 octobre 2024 · Rejeté",
    )
  }
})

// @ts-expect-error a version whose seats or mandates do not read has no answer to whether the view draws a deputy
export type Unchecked = TextData["drawing"]["drawn"]

test("a vote kept but not shown leaves a link's texts as they are without it, the ring included", () => {
  for (const deputy of ["PA720892", "PA1327"])
    assert.deepEqual(textsOf(`?vote=VTANR5L17V1&color=deputies/init.csv:group&deputy=${deputy}`), textsOf(`?deputy=${deputy}`), deputy)
  assert.deepEqual(textsOf("?vote=VTANR5L17V1&color=deputies/init.csv:age&chart=deputies/init.csv:group"), textsOf("?color=deputies/init.csv:age&chart=deputies/init.csv:group"))
})

const value = (count: number, brief: string): LegendValue => ({ key: brief, color: "#000", hollow: false, label: `${brief} (long)`, brief, count, members: [] })

const VOTED: SideLegend = {
  kind: "vote",
  cast: [value(287, "pour"), value(120, "contre"), value(0, "abstention")],
  unvoiced: { label: "n'ont pas voté :", count: 122, members: [], parts: [value(2, "non-votants"), value(120, "absents")] },
  caution: "",
}

const GROUPS: SideLegend = {
  kind: "values",
  values: ["LFI-NFP", "ECOS", "SOC", "GDR", "LIOT", "DEM", "NI", "EPR", "DR", "UDR", "HOR", "RN"].map((name, i) => value([70, 38, 68, 17, 24, 37, 11, 90, 46, 17, 35, 121][i] ?? 0, name)),
  emptySeats: { count: 8, label: "sièges sans député" },
}

test("a vote's description starts with its result, then the counts its figure shows, each value before its brief name, in the legend's order", () => {
  assert.equal(
    textsOf("?vote=VTANR5L17V242", DATA, VOTED).description,
    "Adopté · 287 pour, 120 contre, 0 abstention, 2 non-votants, 120 absents · Scrutin public ordinaire du 4 novembre 2024 · Vote n° 242 en couleur · Siège en hémicycle",
  )
  assert.equal(textsOf("?vote=VTANR5L17V242", DATA, VOTED).title, textsOf("?vote=VTANR5L17V242").title)
})

test("a view without a vote is described by its legend's counts first, its empty seats last", () => {
  assert.equal(
    textsOf("", DATA, GROUPS).description,
    "70 LFI-NFP, 38 ECOS, 68 SOC, 17 GDR, 24 LIOT, 37 DEM, 11 NI, 90 EPR, 46 DR, 17 UDR, 35 HOR, 121 RN, 8 sièges sans député · Les députés de l'Assemblée nationale · Données au 10 octobre 2026",
  )
})

test("a description past 200 characters first drops the sentence naming the vote in colour, which the title names already", () => {
  const long = { ...VOTED, cast: [value(287, "pour, la plus grande part de tous les députés"), value(120, "contre"), value(0, "abstention")] }
  const description = textsOf("?vote=VTANR5L17V242", DATA, long).description
  assert.equal(description, "Adopté · 287 pour, la plus grande part de tous les députés, 120 contre, 0 abstention, 2 non-votants, 120 absents · Scrutin public ordinaire du 4 novembre 2024 · Siège en hémicycle")
  assert.equal(textsOf("?vote=VTANR5L17V242&chart=deputies/init.csv:group", DATA, VOTED).description.includes("Vote n° 242 en couleur"), true)
})

test("a legend too long to fit keeps its largest entries, in the legend's order, ends them with … and never cuts one, within 200 characters", () => {
  const description = textsOf("?vote=VTANR5L17V242&color=deputies/init.csv:group&chart=vote", DATA, GROUPS).description
  assert.equal(description, "Adopté · 70 LFI-NFP, 38 ECOS, 68 SOC, 17 GDR, 24 LIOT, 37 DEM, 90 EPR, 46 DR, 35 HOR, 121 RN, … · Scrutin public ordinaire du 4 novembre 2024 · Groupe politique en couleur · Vote n° 242 en colonnes")
  assert.ok(description.length <= DESCRIPTION_LIMIT)
  const roomless = { ...GROUPS, emptySeats: null, values: [value(3, "a".repeat(140)), value(2, "b".repeat(30)), value(1, "c".repeat(30))] }
  assert.equal(textsOf("", DATA, roomless).description, "Les députés de l'Assemblée nationale · Données au 10 octobre 2026")
})

test("a figure coloured by a number is described by its scale, its mean and the deputies without a value", () => {
  const ramp = (unit: string, missing: number): SideLegend => ({ kind: "ramp", legend: { kind: "ramp", title: "Âge", unit, gradient: ["#fff", "#000"], min: 25, max: 83, mean: 52.14, ticks: [], missing, valueOf: () => null }, ticks: [] })
  assert.equal(textsOf("?color=deputies/init.csv:age", DATA, ramp("ans", 0)).description, "25 à 83 ans, 52,1 ans en moyenne · Les députés de l'Assemblée nationale · Données au 10 octobre 2026")
  assert.deepEqual(
    [1, 2].map(missing => textsOf("?color=deputies/init.csv:age", DATA, ramp("", missing)).description.split(" · ")[0]),
    ["25 à 83, 52,1 en moyenne, 1 non renseigné", "25 à 83, 52,1 en moyenne, 2 non renseignés"],
  )
})

test("a description of exactly 200 characters is kept whole, and one trimmed to exactly 200 too", () => {
  const voted = (brief: string): SideLegend => ({ ...VOTED, cast: [value(287, brief)], unvoiced: null })
  const short = textsOf("?vote=VTANR5L17V242", DATA, voted("x")).description
  const exact = textsOf("?vote=VTANR5L17V242", DATA, voted("x".repeat(1 + DESCRIPTION_LIMIT - short.length))).description
  assert.equal(exact.length, DESCRIPTION_LIMIT)
  assert.match(exact, /Vote n° 242 en couleur/)
  const plain = (brief: string): SideLegend => ({ kind: "values", values: [value(9, brief), value(1, "y".repeat(DESCRIPTION_LIMIT))], emptySeats: null })
  const trimmed = textsOf("", DATA, plain("x")).description
  const fitting = textsOf("", DATA, plain("x".repeat(1 + DESCRIPTION_LIMIT - trimmed.length))).description
  assert.equal(fitting.length, DESCRIPTION_LIMIT)
  assert.match(fitting, /^9 x+, … · /)
})

test("a vote everyone voted in is told by its cast counts alone", () => {
  assert.equal(
    textsOf("?vote=VTANR5L17V242", DATA, { ...VOTED, unvoiced: null }).description,
    "Adopté · 287 pour, 120 contre, 0 abstention · Scrutin public ordinaire du 4 novembre 2024 · Vote n° 242 en couleur · Siège en hémicycle",
  )
})

test("a vote colouring the figure loses the sentence naming it whenever its counts are trimmed or left out", () => {
  const long = { ...VOTED, cast: [value(287, "p".repeat(60)), value(120, "c".repeat(60)), value(0, "abstention")] }
  assert.equal(
    textsOf("?vote=VTANR5L17V242", DATA, long).description,
    `Adopté · 287 ${"p".repeat(60)}, … · Scrutin public ordinaire du 4 novembre 2024 · Siège en hémicycle`,
  )
  const roomless = { ...VOTED, cast: [value(287, "p".repeat(200))], unvoiced: null }
  assert.equal(textsOf("?vote=VTANR5L17V242", DATA, roomless).description, "Adopté · Scrutin public ordinaire du 4 novembre 2024 · Siège en hémicycle")
})
