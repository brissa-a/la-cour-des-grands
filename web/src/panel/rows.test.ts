import assert from "node:assert/strict"
import { constituencyCode } from "../address/codes.ts"
import { PLACE, SEAT, type Places } from "../sources/shapes.ts"
import { test } from "node:test"
import type { CategoryFeature } from "../data/features.ts"
import { PANEL_ORDER } from "../sources/views.ts"
import { mainOf } from "../view/view.ts"
import {
  AGE,
  categoryValues,
  CIVILITY,
  FEATURES,
  GROUP,
  numberValues,
  readerOf,
  readVoteOf,
  SCRUTIN,
  table,
} from "./fixtures.test.ts"
import { voteId } from "../votes/voteId.ts"
import { chosenOf, choiceKey, panelRows, rowKey, type ChosenVote, type Offer, type Row, type RowKey } from "./rows.ts"

export function keyedByHand(row: Row): readonly RowKey[] {
  // @ts-expect-error a row key comes only from rowKey
  return [row.key, "deputies/init.csv:group"]
}

export function rowAgainstChoice(row: Row, offer: Offer): boolean {
  // @ts-expect-error a row key is never compared with a choice key
  return row.key === choiceKey(offer.choice)
}

test("rows follow the panel's order, then the other features in catalog order, then the seat and the vote, each with the colourings and forms the registries accept", () => {
  const REGION: CategoryFeature = { ...CIVILITY, key: "deputies/init.csv:region", title: "Région" }
  const OTHER: CategoryFeature = { ...CIVILITY, key: "f:other", title: "Autre" }
  const rows = panelRows({ features: [OTHER, CIVILITY, AGE, REGION, GROUP], order: PANEL_ORDER, reading: readerOf([]), chosen: null, votes: null, positions: [SEAT] })
  assert.deepEqual(
    rows.map(row => [row.name, row.color.map(offer => offer.label), row.layout.map(offer => offer.label)]),
    [
      ["Groupe politique", ["Palette"], ["Colonnes", "Demi-anneaux"]],
      ["Âge", ["Dégradé"], ["Colonnes", "Demi-anneaux"]],
      ["Civilité", ["Palette"], ["Colonnes", "Demi-anneaux"]],
      ["Région", ["Palette"], ["Colonnes"]],
      ["Autre", ["Palette"], ["Colonnes", "Demi-anneaux"]],
      ["Siège", [], ["Hémicycle"]],
      ["Vote sur un scrutin", ["Palette"], ["Colonnes", "Demi-anneaux"]],
    ],
  )
  for (const row of rows) for (const offer of [...row.color, ...row.layout]) assert.equal(rowKey(mainOf(offer.choice)), row.key, `${row.name} ${offer.label}`)
})

test("where the data has the map, the constituencies come after the seat and offer the map", () => {
  const rows = panelRows({ features: [GROUP], order: PANEL_ORDER, reading: readerOf([]), chosen: null, votes: null, positions: [SEAT, PLACE] }).map(row => [row.name, row.layout.map(offer => offer.label)])
  assert.deepEqual(rows, [
    ["Groupe politique", ["Colonnes", "Demi-anneaux"]],
    ["Siège", ["Hémicycle"]],
    ["Circonscription", ["Carte"]],
    ["Vote sur un scrutin", ["Colonnes", "Demi-anneaux"]],
  ])
})

test("the constituencies' head counts the constituencies of the data once the map is read", () => {
  const code = (value: string) => constituencyCode(value) ?? assert.fail(value)
  const label = { department: "Ain", department_number: "01", constituency_number: "1" }
  const places: Places = { codeOf: new Map(), held: new Set(), atlas: { map: new Map(), labels: new Map([[code("01-1"), label], [code("01-2"), label], [code("099-1"), label]]) } }
  const head = (reading: ReturnType<typeof readerOf>) =>
    panelRows({ features: [], order: [], reading, chosen: null, votes: null, positions: [PLACE] }).flatMap(row => (row.kind === "feature" ? row.figures : []))
  assert.deepEqual(head(readerOf([], null, places)), [{ value: "3", unit: "circonscriptions" }])
  assert.deepEqual(head(readerOf([])), [])
})

test("a row head puts each value before its unit: the count of each of a few values, the number of many, the range of numbers, the seats of the room", () => {
  const REGION: CategoryFeature = { ...CIVILITY, key: "deputies/init.csv:region", title: "Région" }
  const OTHER: CategoryFeature = { ...CIVILITY, key: "f:other", title: "Autre" }
  const THREE: CategoryFeature = { ...CIVILITY, key: "f:three", title: "Trois" }
  const reading = readerOf([
    categoryValues(GROUP, table("a", "b", "c", "d", "e"), ["a", "b", "c", "d", "e", ""]),
    categoryValues(CIVILITY, table("M.", "Mme"), ["M.", "Mme", "M.", "", "M.", "Mme"]),
    categoryValues(REGION, table("n", "s", "e", "o"), ["n", "s", "e", "o", "n", "n"]),
    categoryValues(OTHER, table("w", "x", "y", "z"), ["w", "x", "y", "z", "w", "w"]),
    categoryValues(THREE, table("x", "y", "z"), ["x", "y", "z", "x", "x", "x"]),
    numberValues(AGE, [83, 25, null, 52, 40, 61]),
  ])
  const rows = panelRows({ features: [GROUP, CIVILITY, REGION, OTHER, THREE, AGE], order: [GROUP.key], reading, chosen: null, votes: null, positions: [SEAT] })
  const heads = rows.flatMap(row => (row.kind === "feature" ? [[row.name, row.figures.map(({ value, unit }) => `${value} ${unit}`)]] : []))
  assert.deepEqual(heads, [
    ["Groupe politique", ["5 groupes"]],
    ["Civilité", ["3 M.", "2 Mme"]],
    ["Région", ["4 régions"]],
    ["Autre", ["4 valeurs"]],
    ["Trois", ["4 x", "1 y", "1 z"]],
    ["Âge", ["25–83 ans"]],
    ["Siège", ["8 sièges"]],
  ])
})

test("a number head shows one value when all are equal and nothing when none is known, and an unloaded feature shows no value yet", () => {
  const head = (held: readonly (number | null)[]) => {
    const rows = panelRows({ features: [AGE], order: [], reading: readerOf([numberValues(AGE, held)]), chosen: null, votes: null, positions: [SEAT] })
    const [row] = rows
    return row?.kind === "feature" ? row.figures : assert.fail()
  }
  assert.deepEqual(head([52, 52, null, null, null, 52]), [{ value: "52", unit: "ans" }])
  assert.deepEqual(head([null, null, null, null, null, null]), [])
  const unloaded = panelRows({ features: FEATURES, order: [GROUP.key], reading: () => null, chosen: null, votes: null, positions: [SEAT] })
  assert.deepEqual(unloaded.map(row => (row.kind === "feature" ? row.figures : null)), [[], [], [], [], null])
})

test("before a vote is chosen the vote row's head counts the scrutins, when the catalog knows how many, and a chosen vote leaves its number to say instead", () => {
  const head = (chosen: ChosenVote | null, votes: number | null) => {
    const row = panelRows({ features: FEATURES, order: [GROUP.key], reading: readerOf([]), chosen, votes, positions: [SEAT] }).at(-1)
    return row?.kind === "vote" ? row.figures : assert.fail()
  }
  assert.deepEqual(head(null, 8672), [{ value: "8 672", unit: "scrutins" }])
  assert.deepEqual(head(null, null), [])
  assert.deepEqual(head({ number: 8427 }, 8672), [])
})

test("the chosen vote tells its number only once that very vote is read, not while another one still shows", () => {
  const read = readVoteOf(["for"])
  const other = voteId("VTANR5L17V9000") ?? assert.fail()
  assert.deepEqual(chosenOf(SCRUTIN, read), { number: 8427 })
  assert.deepEqual(chosenOf(SCRUTIN, null), { number: null })
  assert.deepEqual(chosenOf(other, read), { number: null })
  assert.equal(chosenOf(null, read), null)
})
