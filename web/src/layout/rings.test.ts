import assert from "node:assert/strict"
import { test } from "node:test"
import { ringsOf } from "./rings.ts"

test("the selected deputy, the hovered one and the one a finger tap waits on each get a ring, a waiting tap ringed like a hover", () => {
  assert.deepEqual(ringsOf("PA1", "PA2", "PA3"), [
    { id: "PA1", kind: "selected" },
    { id: "PA2", kind: "hovered" },
    { id: "PA3", kind: "hovered" },
  ])
  assert.deepEqual(ringsOf(null, null, "PA3"), [{ id: "PA3", kind: "hovered" }])
  assert.deepEqual(ringsOf("PA1", null, null), [{ id: "PA1", kind: "selected" }])
  assert.deepEqual(ringsOf(null, "PA2", null), [{ id: "PA2", kind: "hovered" }])
  assert.deepEqual(ringsOf("PA1", "PA2", null), [
    { id: "PA1", kind: "selected" },
    { id: "PA2", kind: "hovered" },
  ])
  assert.deepEqual(ringsOf(null, null, null), [])
})

test("a deputy already ringed as selected or hovered gets no second ring", () => {
  assert.deepEqual(ringsOf("PA1", "PA1", "PA1"), [{ id: "PA1", kind: "selected" }])
  assert.deepEqual(ringsOf("PA1", null, "PA1"), [{ id: "PA1", kind: "selected" }])
  assert.deepEqual(ringsOf(null, "PA2", "PA2"), [{ id: "PA2", kind: "hovered" }])
  assert.deepEqual(ringsOf("PA1", "PA2", "PA2"), [
    { id: "PA1", kind: "selected" },
    { id: "PA2", kind: "hovered" },
  ])
})
