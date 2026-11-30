import assert from "node:assert/strict"
import { test } from "node:test"
import { constituencyCode, type ConstituencyCode } from "../address/codes.ts"
import type { Atlas } from "../data/constituencyMap.ts"
import { deputyId } from "../data/deputyId.ts"
import { holdersOn, placesOf } from "./places.ts"

function code(value: string): ConstituencyCode {
  return constituencyCode(value) ?? assert.fail(`invalid constituency fixture "${value}"`)
}

const ATLAS: Atlas = { map: new Map(), labels: new Map() }

test("each deputy drawn is placed in the constituency held that day, those not drawn nowhere, and every constituency held counts as held", () => {
  const [a, b, c] = [deputyId("a"), deputyId("b"), deputyId("c")]
  const places = placesOf(new Map([[code("01-1"), a], [code("75-3"), b], [code("099-2"), c]]), [c, a, deputyId("d")], ATLAS)
  assert.deepEqual(places.codeOf, new Map([[a, code("01-1")], [c, code("099-2")]]))
  assert.deepEqual(places.held, new Set([code("01-1"), code("75-3"), code("099-2")]))
  assert.equal(places.atlas, ATLAS)
})

test("with a vote each constituency goes to whoever held it on the vote's day, without one to today's holder", () => {
  const [left, successor] = [deputyId("left"), deputyId("successor")]
  const today = new Map([[code("01-1"), { id: successor }]])
  const onVoteDay = new Map([[code("01-1"), left]])
  assert.equal(holdersOn(onVoteDay, today), onVoteDay)
  assert.deepEqual(holdersOn(null, today), new Map([[code("01-1"), successor]]))
})
