import assert from "node:assert/strict"
import { PLACE, SEAT } from "../sources/shapes.ts"
import { test } from "node:test"
import type { CategoryFeature, ColorableFeature } from "../data/features.ts"
import { PANEL_ORDER } from "../sources/views.ts"
import { VOTE_COLOR, type View } from "../view/view.ts"
import { AGE, AGE_COLOR, CIVILITY, CIVILITY_COLOR, DEFAULT_VIEW, FEATURES, GROUP, GROUP_COLOR, GROUP_COLUMNS, HEMICYCLE, readerOf, SCRUTIN, VOTE_COLUMNS, VOTE_RINGS } from "./fixtures.test.ts"
import { phraseOf, phraseText, type FixedWord, type MenuWord, type Phrase, type PhraseOption, type PhraseVote } from "./phrase.ts"
import { panelRows, type Row } from "./rows.ts"
import type { Intent } from "./viewState.ts"

const REGION: CategoryFeature = { ...CIVILITY, key: "deputies/init.csv:region", title: "Région" }

const rowsOf = (features: readonly ColorableFeature[]) => panelRows({ features, order: PANEL_ORDER, reading: readerOf([]), chosen: null, votes: null, positions: [SEAT] })

const ROWS = rowsOf([...FEATURES, REGION])

const REGION_ONLY = rowsOf([REGION])

const LOADED: PhraseVote = { date: "2026-07-20" }

const phrase = (view: View, vote: PhraseVote | null = null, pending: Intent | null = null, rows: readonly Row[] = ROWS) => phraseOf({ view, rows, pending, vote })

const said = ({ layout, rank, color }: Phrase) => [layout.word, rank.word, color.word]

const listed = (word: MenuWord | FixedWord) =>
  word.kind === "menu" ? word.options.map(option => [option.label, option.kind === "offer" && option.checked, option.why]) : assert.fail(`${word.title} has no menu`)

const offered = (word: MenuWord | FixedWord, label: string) => {
  const option = word.kind === "menu" ? word.options.find(o => o.label === label) : undefined
  return option?.kind === "offer" ? option.offer.choice : assert.fail(`${word.title}: ${label} cannot be picked`)
}

const MENU: MenuWord = { kind: "menu", title: "Disposition", word: "en colonnes", asked: false, options: [] }
const FIXED: FixedWord = { kind: "fixed", title: "Rangés par", word: "chacun à sa place" }

export const impossible: readonly (PhraseOption | Phrase)[] = [
  // @ts-expect-error a greyed option is never shown as the one chosen
  { kind: "off", label: "groupe", why: "impossible en demi-cercle", checked: true },
  // @ts-expect-error a greyed option always says why
  { kind: "off", label: "groupe", why: null },
  // @ts-expect-error a greyed option carries nothing to press
  { kind: "off", label: "groupe", why: "impossible en demi-cercle", offer: { channel: "layout", choice: GROUP_COLUMNS, label: "Colonnes", glyph: [{ kind: "dot", x: 0, y: 0, r: 1 }] } },
  // @ts-expect-error only the rank can be fixed by the form, the colour always opens a menu
  { layout: MENU, rank: MENU, color: FIXED },
  // @ts-expect-error only the rank can be fixed by the form, the layout always opens a menu
  { layout: FIXED, rank: MENU, color: MENU },
]

test("at rest the phrase says the hemicycle, each in place, coloured by group: the place is fixed by the form and the two other words open their menus", () => {
  const { layout, rank, color } = phrase(DEFAULT_VIEW)
  assert.deepEqual(said(phrase(DEFAULT_VIEW)), ["dans l'hémicycle", "chacun à sa place", "leur groupe"])
  assert.deepEqual(rank, { kind: "fixed", title: "Rangés par", word: "chacun à sa place" })
  assert.deepEqual([layout.title, layout.asked, color.title, color.asked], ["Disposition", false, "Colorés selon", false])
  assert.deepEqual(listed(color), [
    ["leur groupe", true, null],
    ["leur âge", false, null],
    ["leur civilité", false, null],
    ["leur région", false, null],
    ["leur vote", false, "à choisir dans la liste des votes"],
  ])
  assert.deepEqual(offered(color, "leur âge"), AGE_COLOR)
  assert.deepEqual(offered(color, "leur vote"), VOTE_COLOR)
})

test("the layout menu offers each form from the source the view ranks by, else from the colour's, else from the first that takes it", () => {
  const atRest = phrase({ scrutin: null, color: AGE_COLOR, layout: HEMICYCLE })
  assert.deepEqual(listed(atRest.layout), [
    ["dans l'hémicycle", true, null],
    ["en colonnes", false, null],
    ["en demi-cercle", false, null],
  ])
  assert.deepEqual(offered(atRest.layout, "en colonnes"), { form: "columns", picks: { main: AGE } })
  assert.deepEqual(offered(atRest.layout, "en demi-cercle"), { form: "halfRings", picks: { main: AGE } })
  const ranked = phrase({ scrutin: null, color: GROUP_COLOR, layout: { form: "columns", picks: { main: CIVILITY } } })
  assert.deepEqual(offered(ranked.layout, "en colonnes"), { form: "columns", picks: { main: CIVILITY } })
  assert.deepEqual(offered(ranked.layout, "en demi-cercle"), { form: "halfRings", picks: { main: CIVILITY } })
  assert.deepEqual(offered(ranked.layout, "dans l'hémicycle"), HEMICYCLE)
  assert.deepEqual(listed(ranked.layout).map(([, checked]) => checked), [false, true, false])
  const voted = phrase({ scrutin: SCRUTIN, color: VOTE_COLOR, layout: HEMICYCLE }, LOADED)
  assert.deepEqual(offered(voted.layout, "en colonnes"), VOTE_COLUMNS)
  assert.deepEqual(offered(voted.layout, "en demi-cercle"), VOTE_RINGS)
})

test("ranked by the regions, the half circle falls to the colour's source, else to the first that takes it, and waits for a vote when only the vote does", () => {
  const regions = { form: "columns", picks: { main: REGION } } as const
  assert.deepEqual(offered(phrase({ scrutin: null, color: AGE_COLOR, layout: regions }).layout, "en demi-cercle"), { form: "halfRings", picks: { main: AGE } })
  assert.deepEqual(offered(phrase({ scrutin: null, color: { paint: "palette", of: REGION }, layout: regions }).layout, "en demi-cercle"), { form: "halfRings", picks: { main: GROUP } })
  const alone = phrase({ scrutin: null, color: { paint: "palette", of: REGION }, layout: regions }, null, null, REGION_ONLY)
  assert.deepEqual(listed(alone.layout).at(-1), ["en demi-cercle", false, "selon un vote, à choisir dans la liste des votes"])
  assert.deepEqual(offered(alone.layout, "en demi-cercle"), VOTE_RINGS)
})

test("where the data has the map, the layout menu ends with it, and on the map each deputy is fixed in their constituency", () => {
  const rows = panelRows({ features: FEATURES, order: PANEL_ORDER, reading: readerOf([]), chosen: null, votes: null, positions: [SEAT, PLACE] })
  const map = { form: "map", picks: { main: PLACE } } as const
  const atRest = phrase(DEFAULT_VIEW, null, null, rows)
  assert.deepEqual(listed(atRest.layout).map(([label]) => label), ["dans l'hémicycle", "en colonnes", "en demi-cercle", "sur la carte"])
  assert.deepEqual(offered(atRest.layout, "sur la carte"), map)
  const onMap = phrase({ scrutin: null, color: AGE_COLOR, layout: map }, null, null, rows)
  assert.deepEqual(said(onMap), ["sur la carte", "chacun dans sa circonscription", "leur âge"])
  assert.deepEqual(onMap.rank, { kind: "fixed", title: "Rangés par", word: "chacun dans sa circonscription" })
  assert.deepEqual(listed(onMap.layout).map(([, checked]) => checked), [false, false, false, true])
  assert.deepEqual(offered(onMap.layout, "en colonnes"), { form: "columns", picks: { main: AGE } })
  assert.deepEqual(offered(onMap.layout, "dans l'hémicycle"), HEMICYCLE)
  assert.ok(listed(phrase({ scrutin: null, color: GROUP_COLOR, layout: GROUP_COLUMNS }, null, null, rows).rank).every(([label]) => label !== "Circonscription" && label !== "Siège"))
})

test("a form that no source can take is left out of the layout menu", () => {
  const noVoteRow = REGION_ONLY.filter(row => row.kind !== "vote")
  assert.deepEqual(listed(phrase(DEFAULT_VIEW, null, null, noVoteRow).layout).map(([label]) => label), ["dans l'hémicycle", "en colonnes"])
})

test("the rank menu offers every source in the form shown, and greys those the form cannot take, saying why", () => {
  const columns = phrase({ scrutin: null, color: GROUP_COLOR, layout: { form: "columns", picks: { main: AGE } } })
  assert.deepEqual(columns.rank.kind === "menu" && [columns.rank.title, columns.rank.word, columns.rank.asked], ["Rangés par", "âge", false])
  assert.deepEqual(listed(columns.rank), [
    ["groupe", false, null],
    ["âge", true, null],
    ["civilité", false, null],
    ["région", false, null],
    ["leur vote", false, "à choisir dans la liste des votes"],
  ])
  assert.deepEqual(offered(columns.rank, "civilité"), { form: "columns", picks: { main: CIVILITY } })
  const rings = phrase({ scrutin: SCRUTIN, color: GROUP_COLOR, layout: VOTE_RINGS }, LOADED)
  assert.deepEqual(listed(rings.rank), [
    ["groupe", false, null],
    ["âge", false, null],
    ["civilité", false, null],
    ["région", false, "trop de régions pour un demi-cercle"],
    ["leur vote du 20 juillet 2026", true, null],
  ])
  assert.deepEqual(rings.rank.kind === "menu" && rings.rank.options.map(option => option.kind), ["offer", "offer", "offer", "off", "offer"])
  assert.deepEqual(offered(rings.rank, "âge"), { form: "halfRings", picks: { main: AGE } })
  const byAge = phrase({ scrutin: null, color: GROUP_COLOR, layout: { form: "halfRings", picks: { main: AGE } } })
  assert.deepEqual(said(byAge), ["en demi-cercle", "âge", "leur groupe"])
  assert.deepEqual(listed(byAge.rank).map(([label, checked]) => [label, checked]), [["groupe", false], ["âge", true], ["civilité", false], ["région", false], ["leur vote", false]])
  const withoutRings = ROWS.map(row => ({ ...row, layout: row.layout.filter(offer => offer.choice.form !== "halfRings" || row.kind === "vote") }))
  assert.deepEqual(listed(phrase({ scrutin: SCRUTIN, color: GROUP_COLOR, layout: VOTE_RINGS }, LOADED, null, withoutRings).rank)[0], ["groupe", false, "impossible en demi-cercle"])
})

test("a vote waited for shows as the word asked, in the channel that waits, with the form it waits in", () => {
  const rings = phrase(DEFAULT_VIEW, null, { channel: "layout", choice: VOTE_RINGS })
  assert.deepEqual(said(rings), ["en demi-cercle", "leur vote ?", "leur groupe"])
  assert.deepEqual([rings.layout.asked, rings.rank.kind === "menu" && rings.rank.asked, rings.color.asked], [false, true, false])
  assert.deepEqual(listed(rings.layout).map(([, checked]) => checked), [false, false, true])
  const colour = phrase({ scrutin: null, color: AGE_COLOR, layout: GROUP_COLUMNS }, null, { channel: "color", choice: VOTE_COLOR })
  assert.deepEqual(said(colour), ["en colonnes", "groupe", "leur vote ?"])
  assert.deepEqual([colour.rank.kind === "menu" && colour.rank.asked, colour.color.asked], [false, true])
  assert.deepEqual(listed(colour.color).at(-1), ["leur vote", true, "à choisir dans la liste des votes"])
})

test("a chosen vote is named with its date once loaded, no longer asks to be chosen, and a view ranked and coloured by it says « ce vote » for the colour", () => {
  const voted = (view: View, vote: PhraseVote) => said(phrase(view, vote))
  assert.deepEqual(voted({ scrutin: SCRUTIN, color: VOTE_COLOR, layout: HEMICYCLE }, LOADED), ["dans l'hémicycle", "chacun à sa place", "leur vote du 20 juillet 2026"])
  assert.deepEqual(voted({ scrutin: SCRUTIN, color: VOTE_COLOR, layout: HEMICYCLE }, { date: null }), ["dans l'hémicycle", "chacun à sa place", "leur vote"])
  assert.deepEqual(voted({ scrutin: SCRUTIN, color: VOTE_COLOR, layout: VOTE_RINGS }, LOADED), ["en demi-cercle", "leur vote du 20 juillet 2026", "ce vote"])
  assert.deepEqual(voted({ scrutin: SCRUTIN, color: GROUP_COLOR, layout: VOTE_COLUMNS }, LOADED), ["en colonnes", "leur vote du 20 juillet 2026", "leur groupe"])
  assert.deepEqual(voted({ scrutin: SCRUTIN, color: VOTE_COLOR, layout: GROUP_COLUMNS }, LOADED), ["en colonnes", "groupe", "leur vote du 20 juillet 2026"])
  const kept = phrase({ scrutin: null, color: CIVILITY_COLOR, layout: GROUP_COLUMNS }, { date: null })
  assert.deepEqual(listed(kept.color).at(-1), ["leur vote", false, null])
  assert.deepEqual(listed(kept.rank).at(-1), ["leur vote", false, null])
  assert.equal(listed(kept.layout).at(-1)?.[2], null)
})

test("the phrase reads as one sentence to share, with « par » only before a rank the reader picks", () => {
  assert.equal(phraseText(phrase(DEFAULT_VIEW)), "Les députés dans l'hémicycle, rangés chacun à sa place, colorés selon leur groupe.")
  assert.equal(phraseText(phrase({ scrutin: null, color: AGE_COLOR, layout: GROUP_COLUMNS })), "Les députés en colonnes, rangés par groupe, colorés selon leur âge.")
  assert.equal(phraseText(phrase({ scrutin: SCRUTIN, color: VOTE_COLOR, layout: VOTE_RINGS }, LOADED)), "Les députés en demi-cercle, rangés par leur vote du 20 juillet 2026, colorés selon ce vote.")
})
