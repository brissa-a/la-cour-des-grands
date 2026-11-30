import assert from "node:assert/strict"
import { test } from "node:test"
import { step, stepAcross } from "./neighbours.ts"

test("an arrow moves along the line of the deputy it starts from, and stops at the line's ends", () => {
  const lines = [["a", "b"], ["c", "d", "e"]]
  assert.deepEqual([step(lines, "d", "left"), step(lines, "d", "right")], ["c", "e"])
  assert.deepEqual([step(lines, "c", "left"), step(lines, "e", "right"), step(lines, "z", "right")], [null, null, null])
})

test("an arrow passes over the deputy whose sheet is open, and stops when that deputy ends the line", () => {
  const lines = [["a", "b", "c", "d"]]
  assert.deepEqual([step(lines, "a", "right", "b"), step(lines, "d", "left", "c"), step(lines, "b", "right", "d")], ["c", "b", "c"])
  assert.deepEqual([step(lines, "b", "left", "a"), step(lines, "c", "right", "d")], [null, null])
})

test("a card's arrow carries on into the next or previous line, and stops only at the figure's first and last deputies", () => {
  const lines = [["a", "b"], ["c", "d"], ["e"]]
  assert.deepEqual([stepAcross(lines, "b", "right", null), stepAcross(lines, "c", "left", null), stepAcross(lines, "d", "right", null)], ["c", "b", "e"])
  assert.deepEqual([stepAcross(lines, "a", "left", null), stepAcross(lines, "e", "right", null), stepAcross(lines, "z", "right", null)], [null, null, null])
})

test("a card's arrow passes over the deputy whose sheet is open, across the end of a line too", () => {
  const lines = [["a", "b"], ["c", "d"]]
  assert.deepEqual([stepAcross(lines, "b", "right", "c"), stepAcross(lines, "d", "left", "c"), stepAcross(lines, "a", "right", "b")], ["d", "b", "c"])
  assert.deepEqual([stepAcross(lines, "b", "left", "a"), stepAcross(lines, "c", "right", "d")], [null, null])
})
