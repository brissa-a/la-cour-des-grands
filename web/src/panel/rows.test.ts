import assert from "node:assert/strict"
import { PLACE, SEAT, VOTE } from "../sources/shapes.ts"
import { test } from "node:test"
import type { CategoryFeature } from "../data/features.ts"
import { PANEL_ORDER } from "../sources/views.ts"
import { mainOf } from "../view/view.ts"
import { AGE, CIVILITY, GROUP, readVoteOf, SCRUTIN } from "./fixtures.test.ts"
import { voteId } from "../votes/voteId.ts"
import { chosenOf, offerRows, rowKey, type Row, type RowKey } from "./rows.ts"

export function keyedByHand(row: Row): readonly RowKey[] {
  // @ts-expect-error a row key comes only from rowKey
  return [row.key, "deputies/init.csv:group"]
}

test("rows follow the given order, then the other features in catalog order, then the positions and the vote, each with the colourings and forms the registries accept", () => {
  const REGION: CategoryFeature = { ...CIVILITY, key: "deputies/init.csv:region", title: "Région" }
  const OTHER: CategoryFeature = { ...CIVILITY, key: "f:other", title: "Autre" }
  const rows = offerRows({ features: [OTHER, CIVILITY, AGE, REGION, GROUP], order: PANEL_ORDER, positions: [SEAT, PLACE] })
  assert.deepEqual(
    rows.map(row => [row.key, row.color.map(offer => offer.choice.paint), row.layout.map(offer => offer.choice.form)]),
    [
      [rowKey(GROUP), ["palette"], ["columns", "halfRings"]],
      [rowKey(AGE), ["gradient"], ["columns", "halfRings"]],
      [rowKey(CIVILITY), ["palette"], ["columns", "halfRings"]],
      [rowKey(REGION), ["palette"], ["columns"]],
      [rowKey(OTHER), ["palette"], ["columns", "halfRings"]],
      [rowKey(SEAT), [], ["hemicycle"]],
      [rowKey(PLACE), [], ["map"]],
      [rowKey(VOTE), ["palette"], ["columns", "halfRings"]],
    ],
  )
  for (const row of rows) for (const offer of [...row.color, ...row.layout]) assert.equal(rowKey(mainOf(offer.choice)), row.key, `${row.key} ${offer.channel}`)
})

test("the chosen vote tells its number only once that very vote is read, not while another one still shows", () => {
  const read = readVoteOf(["for"])
  const other = voteId("VTANR5L17V9000") ?? assert.fail()
  assert.deepEqual(chosenOf(SCRUTIN, read), { number: 8427 })
  assert.deepEqual(chosenOf(SCRUTIN, null), { number: null })
  assert.deepEqual(chosenOf(other, read), { number: null })
  assert.equal(chosenOf(null, read), null)
})
