import assert from "node:assert/strict"
import { test } from "node:test"
import { PLACE } from "../sources/shapes.ts"
import { VOTE_COLOR, type View } from "../view/view.ts"
import { AGE_COLOR, DEFAULT_VIEW, SCRUTIN, VOTE_COLUMNS, VOTE_RINGS } from "./fixtures.test.ts"
import { composition, sentenceText, summary } from "./summary.ts"

test("the summary says the colour channel, then the layout channel, each led by the feature, the map as « sur la carte »", () => {
  const said = (view: View, number: number | null) => summary(view, { number }).map(sentenceText)
  assert.deepEqual(said(DEFAULT_VIEW, null), ["Groupe politique en couleur", "Siège en hémicycle"])
  assert.deepEqual(said({ scrutin: SCRUTIN, color: AGE_COLOR, layout: VOTE_RINGS }, 8427), ["Âge en couleur", "Vote n° 8427 en demi-anneaux"])
  assert.deepEqual(said({ scrutin: SCRUTIN, color: VOTE_COLOR, layout: VOTE_COLUMNS }, null), ["Vote sur un scrutin en couleur", "Vote sur un scrutin en colonnes"])
  assert.deepEqual(said({ scrutin: null, color: AGE_COLOR, layout: { form: "map", picks: { main: PLACE } } }, null), ["Âge en couleur", "Circonscription sur la carte"])
  assert.deepEqual(summary({ scrutin: SCRUTIN, color: AGE_COLOR, layout: VOTE_RINGS }, null).map(sentenceText), ["Âge en couleur", "Vote sur un scrutin en demi-anneaux"])
})

test("a past composition gives its date, then its empty seats when there are some", () => {
  assert.equal(composition("2026-07-20", 13), "Composition au 20 juil. 2026 · 13 sièges vides")
  assert.equal(composition("2026-07-20", 1), "Composition au 20 juil. 2026 · 1 siège vide")
  assert.equal(composition("2026-07-20", 0), "Composition au 20 juil. 2026")
})
