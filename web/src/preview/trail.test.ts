import assert from "node:assert/strict"
import { test } from "node:test"
import { calmDelay, extend } from "./trail.ts"

test("a trail starts still where the pointer comes in, then records each move's length, sideways and up or down alike", () => {
  const first = extend(null, { x: 3, y: 100 }, 10, 100)
  assert.deepEqual(first, { last: { x: 3, y: 100 }, since: 10, moves: [] })
  const second = extend(first, { x: 6, y: 104 }, 20, 100)
  assert.deepEqual(second, { last: { x: 6, y: 104 }, since: 10, moves: [{ t: 20, length: 5 }] })
})

test("a trail forgets the moves made a full window ago or earlier, but keeps when the pointer came in", () => {
  let trail = extend(null, { x: 0, y: 0 }, 0, 100)
  for (const t of [50, 100, 150]) trail = extend(trail, { x: t, y: 0 }, t, 100)
  assert.deepEqual(trail.moves.map(m => m.t), [100, 150])
  assert.equal(trail.since, 0)
})

test("the pointer is calm at once when the distance it covered over the window is within the limit, the limit itself included", () => {
  assert.equal(calmDelay([], 60, 100, 10), 0)
  assert.equal(calmDelay([{ t: 0, length: 5 }, { t: 50, length: 5 }], 60, 100, 10), 0)
})

test("a pointer that went too far is calm once the oldest moves that break the limit leave the window", () => {
  assert.equal(calmDelay([{ t: 0, length: 8 }, { t: 50, length: 8 }], 60, 100, 10), 40)
  assert.equal(calmDelay([{ t: 0, length: 8 }, { t: 30, length: 8 }, { t: 50, length: 8 }], 60, 100, 10), 70)
})
