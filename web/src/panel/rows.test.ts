import assert from "node:assert/strict"
import { constituencyCode } from "../address/codes.ts"
import { PLACE, SEAT, type Places } from "../sources/shapes.ts"
import { test } from "node:test"
import type { CategoryFeature } from "../data/features.ts"
import { PANEL_ORDER } from "../sources/views.ts"
import { mainOf, VOTE_COLOR, type View } from "../view/view.ts"
import {
  AGE,
  AGE_COLOR,
  categoryValues,
  CIVILITY,
  DEFAULT_VIEW,
  FEATURES,
  GROUP,
  GROUP_COLOR,
  GROUP_COLUMNS,
  numberValues,
  readerOf,
  readVoteOf,
  SCRUTIN,
  table,
  VOTE_COLUMNS,
  VOTE_RINGS,
} from "./fixtures.test.ts"
import { voteId } from "../votes/voteId.ts"
import { CHANNELS, chosenOf, choiceKey, drawnOn, greyedReason, holds, layoutHint, offerLabel, panelRows, PHONE_LAYOUTS, pressed, replaces, rowHint, rowKey, rowTip, unfoldedRow, type ChosenVote, type Offer, type Row, type RowKey } from "./rows.ts"

const rowsWith = (chosen: ChosenVote | null, reading = readerOf([])) => panelRows({ features: FEATURES, order: [GROUP.key], reading, chosen, votes: null, screen: "desktop", positions: [SEAT] })

const named = (rows: readonly Row[], name: string) => rows.find(row => row.name === name) ?? assert.fail(name)

export function keyedByHand(row: Row): readonly RowKey[] {
  // @ts-expect-error a row key comes only from rowKey
  return [row.key, "deputies/init.csv:group"]
}

export function rowAgainstChoice(row: Row, offer: Offer): boolean {
  // @ts-expect-error a row key is never compared with a choice key
  return row.key === choiceKey(offer.choice)
}

export const PHONE_HEMICYCLE_FOR_A_CATEGORY = {
  ...PHONE_LAYOUTS,
  // @ts-expect-error the phone offers the hemicycle to the seats alone
  category: ["columns", "hemicycle"],
} satisfies typeof PHONE_LAYOUTS

test("rows follow the panel's order, then the other features in catalog order, then the seat and the vote, each with the colourings and forms the registries accept", () => {
  const REGION: CategoryFeature = { ...CIVILITY, key: "deputies/init.csv:region", title: "Région" }
  const OTHER: CategoryFeature = { ...CIVILITY, key: "f:other", title: "Autre" }
  const rows = panelRows({ features: [OTHER, CIVILITY, AGE, REGION, GROUP], order: PANEL_ORDER, reading: readerOf([]), chosen: null, votes: null, screen: "desktop", positions: [SEAT] })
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

test("where the data has the map, the constituencies come after the seat and offer the map, on the computer only until the phone's bottom sheet", () => {
  const rows = (screen: "desktop" | "phone") =>
    panelRows({ features: [GROUP], order: PANEL_ORDER, reading: readerOf([]), chosen: null, votes: null, screen, positions: [SEAT, PLACE] }).map(row => [row.name, row.layout.map(offer => offer.label)])
  assert.deepEqual(rows("desktop"), [
    ["Groupe politique", ["Colonnes", "Demi-anneaux"]],
    ["Siège", ["Hémicycle"]],
    ["Circonscription", ["Carte"]],
    ["Vote sur un scrutin", ["Colonnes", "Demi-anneaux"]],
  ])
  assert.deepEqual(rows("phone").map(([name]) => name), ["Groupe politique", "Siège", "Vote sur un scrutin"])
})

test("the constituencies' head counts the constituencies of the data once the map is read, and their row tells each deputy is in theirs", () => {
  const code = (value: string) => constituencyCode(value) ?? assert.fail(value)
  const label = { department: "Ain", department_number: "01", constituency_number: "1" }
  const places: Places = { codeOf: new Map(), held: new Set(), atlas: { map: new Map(), labels: new Map([[code("01-1"), label], [code("01-2"), label], [code("099-1"), label]]) } }
  const head = (reading: ReturnType<typeof readerOf>) =>
    panelRows({ features: [], order: [], reading, chosen: null, votes: null, screen: "desktop", positions: [PLACE] }).flatMap(row => (row.kind === "feature" ? row.figures : []))
  assert.deepEqual(head(readerOf([], null, places)), [{ value: "3", unit: "circonscriptions" }])
  assert.deepEqual(head(readerOf([])), [])
  const map = { form: "map", picks: { main: PLACE } } as const
  assert.equal(layoutHint(map, readerOf([], null, places)(PLACE)), "Chaque député dans sa circonscription")
})

test("a link asking the phone for a layout it does not offer yet draws the first one it offers for that source, the map giving way to the hemicycle", () => {
  const mapView: View = { scrutin: null, color: GROUP_COLOR, layout: { form: "map", picks: { main: PLACE } } }
  const groupRings: View = { scrutin: null, color: AGE_COLOR, layout: { form: "halfRings", picks: { main: GROUP } } }
  const voteRings: View = { scrutin: SCRUTIN, color: GROUP_COLOR, layout: VOTE_RINGS }
  assert.deepEqual(drawnOn(mapView, "phone"), { ...mapView, layout: { form: "hemicycle", picks: { main: SEAT } } })
  assert.deepEqual(drawnOn(groupRings, "phone"), { ...groupRings, layout: GROUP_COLUMNS })
  assert.equal(drawnOn(voteRings, "phone"), voteRings)
  assert.equal(drawnOn(DEFAULT_VIEW, "phone"), DEFAULT_VIEW)
  assert.equal(drawnOn(mapView, "desktop"), mapView)
  assert.equal(drawnOn(groupRings, "desktop"), groupRings)
})

test("on the phone the features keep their columns alone while the vote keeps its half rings, as before the half circle opened to features", () => {
  const rows = panelRows({ features: [GROUP, AGE, CIVILITY], order: PANEL_ORDER, reading: readerOf([]), chosen: null, votes: null, screen: "phone", positions: [SEAT] })
  assert.deepEqual(
    rows.map(row => [row.name, row.layout.map(offer => offer.label)]),
    [
      ["Groupe politique", ["Colonnes"]],
      ["Âge", ["Colonnes"]],
      ["Civilité", ["Colonnes"]],
      ["Siège", ["Hémicycle"]],
      ["Vote sur un scrutin", ["Colonnes", "Demi-anneaux"]],
    ],
  )
})

test("exactly one colour glyph and one layout glyph are pressed across the panel, the ones the view shows", () => {
  const rows = rowsWith({ number: 8427 })
  const pressedIn = (view: View) => CHANNELS.map(channel => rows.flatMap(row => row[channel].filter(offer => pressed(view, offer)).map(offer => offerLabel(row, offer))))
  assert.deepEqual(pressedIn(DEFAULT_VIEW), [["Groupe politique en couleur · Palette"], ["Siège en hémicycle"]])
  assert.deepEqual(pressedIn({ scrutin: null, color: GROUP_COLOR, layout: GROUP_COLUMNS }), [["Groupe politique en couleur · Palette"], ["Groupe politique en colonnes"]])
  assert.deepEqual(pressedIn({ scrutin: SCRUTIN, color: AGE_COLOR, layout: VOTE_RINGS }), [["Âge en couleur · Dégradé"], ["Vote n° 8427 en demi-anneaux"]])
  assert.deepEqual(pressedIn({ scrutin: SCRUTIN, color: VOTE_COLOR, layout: VOTE_COLUMNS }), [["Vote n° 8427 en couleur · Palette"], ["Vote n° 8427 en colonnes"]])
})

test("each row knows the channels it holds, and the row holding the layout is the one unfolded", () => {
  const rows = rowsWith({ number: 8427 })
  const held = (view: View) => rows.flatMap(row => holds(view, row).map(channel => `${row.name} ${channel}`))
  assert.deepEqual(held(DEFAULT_VIEW), ["Groupe politique color", "Siège layout"])
  assert.deepEqual(held({ scrutin: SCRUTIN, color: VOTE_COLOR, layout: VOTE_RINGS }), ["Vote sur un scrutin color", "Vote sur un scrutin layout"])
  assert.equal(unfoldedRow(DEFAULT_VIEW), named(rows, "Siège").key)
  assert.equal(unfoldedRow({ scrutin: SCRUTIN, color: GROUP_COLOR, layout: VOTE_RINGS }), named(rows, "Vote sur un scrutin").key)
})

test("before a vote is chosen only the vote row is greyed, saying why, and a chosen vote, even one out of the view, enables it", () => {
  const greyed = (chosen: ChosenVote | null) => rowsWith(chosen).map(row => [row.name, greyedReason(row)])
  assert.deepEqual(greyed(null), [
    ["Groupe politique", null],
    ["Civilité", null],
    ["Âge", null],
    ["Siège", null],
    ["Vote sur un scrutin", "Choisissez d'abord un scrutin"],
  ])
  assert.ok(greyed({ number: null }).every(([, reason]) => reason === null))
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
  const rows = panelRows({ features: [GROUP, CIVILITY, REGION, OTHER, THREE, AGE], order: [GROUP.key], reading, chosen: null, votes: null, screen: "desktop", positions: [SEAT] })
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
    const rows = panelRows({ features: [AGE], order: [], reading: readerOf([numberValues(AGE, held)]), chosen: null, votes: null, screen: "desktop", positions: [SEAT] })
    const [row] = rows
    return row?.kind === "feature" ? row.figures : assert.fail()
  }
  assert.deepEqual(head([52, 52, null, null, null, 52]), [{ value: "52", unit: "ans" }])
  assert.deepEqual(head([null, null, null, null, null, null]), [])
  const unloaded = panelRows({ features: FEATURES, order: [GROUP.key], reading: () => null, chosen: null, votes: null, screen: "desktop", positions: [SEAT] })
  assert.deepEqual(unloaded.map(row => (row.kind === "feature" ? row.figures : null)), [[], [], [], [], null])
})

test("a glyph of another row says which feature it takes the channel from, and one of the holding row says nothing", () => {
  const rows = rowsWith({ number: 8427 })
  const offer = (name: string, channel: "color" | "layout", index = 0) => named(rows, name)[channel][index] ?? assert.fail(`${name} ${channel}`)
  const view: View = { scrutin: SCRUTIN, color: GROUP_COLOR, layout: VOTE_COLUMNS }
  assert.equal(replaces(view, offer("Civilité", "color"), { number: 8427 }), "Remplace Groupe politique en couleur")
  assert.equal(replaces(view, offer("Âge", "layout"), { number: 8427 }), "Remplace Vote n° 8427 en disposition")
  assert.equal(replaces(view, offer("Vote sur un scrutin", "layout", 1), { number: 8427 }), null)
  assert.equal(replaces(view, offer("Groupe politique", "layout"), null), "Remplace Vote sur un scrutin en disposition")
  assert.equal(replaces(view, offer("Groupe politique", "color"), null), null)
})

test("the unfolded row tells the order its form lays the parts in, the absent set apart by the half-rings", () => {
  const vote = readVoteOf(["for", "against", "abstain", "absent", "for", "against"])
  const reading = readerOf([categoryValues(GROUP, table("p", "q", "r"), ["r", "p", "", "q", "p", "p"]), numberValues(AGE, [27, 81, null, 40, 33, 52])], vote)
  assert.equal(layoutHint(GROUP_COLUMNS, reading(GROUP)), "de p à r")
  assert.equal(layoutHint({ form: "columns", picks: { main: AGE } }, reading(AGE)), "de 25–29 ans à 80–84 ans")
  assert.equal(layoutHint(VOTE_COLUMNS, reading(VOTE_COLUMNS.picks.main)), "de Pour à Absent")
  assert.equal(layoutHint(VOTE_RINGS, reading(VOTE_RINGS.picks.main)), "de Pour à Abstention")
  assert.equal(layoutHint(DEFAULT_VIEW.layout, reading(DEFAULT_VIEW.layout.picks.main)), "Chaque député à sa place")
  assert.equal(layoutHint(GROUP_COLUMNS, null), null)
  const single = readerOf([categoryValues(GROUP, table("a", "b"), ["a", "a", "", "a", "a", "a"])])
  assert.equal(layoutHint(GROUP_COLUMNS, single(GROUP)), "a")
  const none = readerOf([categoryValues(GROUP, table("a"), ["", "", "", "", "", ""])])
  assert.equal(layoutHint(GROUP_COLUMNS, none(GROUP)), null)
})

test("the order hint elides « de » before a vowel, accented or capital, but not before an h", () => {
  const hint = (first: string, last: string) => layoutHint(GROUP_COLUMNS, readerOf([categoryValues(GROUP, table(first, last), [first, last, "", "", "", ""])])(GROUP))
  assert.equal(hint("Auvergne-Rhône-Alpes", "Occitanie"), "d'Auvergne-Rhône-Alpes à Occitanie")
  assert.equal(hint("Île-de-France", "Normandie"), "d'Île-de-France à Normandie")
  assert.equal(hint("écologistes", "radicaux"), "d'écologistes à radicaux")
  assert.equal(hint("Hauts-de-France", "Bretagne"), "de Hauts-de-France à Bretagne")
  assert.equal(hint("Bretagne", "Occitanie"), "de Bretagne à Occitanie")
})

test("before a vote is chosen the vote row's head counts the scrutins, when the catalog knows how many, and a chosen vote leaves its number to say instead", () => {
  const head = (chosen: ChosenVote | null, votes: number | null) => {
    const row = panelRows({ features: FEATURES, order: [GROUP.key], reading: readerOf([]), chosen, votes, screen: "desktop", positions: [SEAT] }).at(-1)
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

test("only the unfolded row tells the order of the form it is laid out in", () => {
  const reading = readerOf([categoryValues(GROUP, table("p", "q", "r"), ["r", "p", "", "q", "p", "p"])])
  const rows = rowsWith(null, reading)
  const hints = (view: View) => rows.map(row => rowHint(view, row, reading))
  assert.deepEqual(hints({ scrutin: null, color: AGE_COLOR, layout: GROUP_COLUMNS }), ["de p à r", null, null, null, null])
  assert.deepEqual(hints(DEFAULT_VIEW), [null, null, null, "Chaque député à sa place", null])
})

test("a glyph's tip says why its row waits before it says which feature it takes the channel from", () => {
  const view: View = { scrutin: null, color: GROUP_COLOR, layout: GROUP_COLUMNS }
  const waiting = named(rowsWith(null), "Vote sur un scrutin")
  const age = named(rowsWith(null), "Âge")
  assert.equal(rowTip(view, waiting, waiting.layout[0] ?? assert.fail(), null), "Choisissez d'abord un scrutin")
  assert.equal(rowTip(view, age, age.layout[0] ?? assert.fail(), null), "Remplace Groupe politique en disposition")
  const ready = named(rowsWith({ number: 8427 }), "Vote sur un scrutin")
  assert.equal(rowTip(view, ready, ready.color[0] ?? assert.fail(), { number: 8427 }), "Remplace Groupe politique en couleur")
})
