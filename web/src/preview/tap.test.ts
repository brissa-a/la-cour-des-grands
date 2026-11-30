import assert from "node:assert/strict"
import { test } from "node:test"
import { deputyId } from "../data/deputyId.ts"
import type { Card, Via } from "./previewStore.ts"
import { phoneTap, wideTap } from "./tap.ts"

const A = { id: deputyId("PA1") }
const B = { id: deputyId("PA2") }
const card = (id: typeof A.id, via: Via): Card => ({ id, geometry: null, visible: true, via })

export const impossibleCards: readonly Card[] = [
  // @ts-expect-error a card says whether a finger or the pointer brought it
  { id: A.id, geometry: null, visible: true },
]

test("a mouse click opens the deputy's sheet at once, and a click beside every dot closes it, whatever card is shown", () => {
  for (const pointer of ["mouse", "pen"]) {
    assert.deepEqual(wideTap(A, pointer, card(B.id, "tap")), { kind: "open", id: A.id })
    assert.deepEqual(wideTap(A, pointer, null), { kind: "open", id: A.id })
    assert.deepEqual(wideTap(null, pointer, card(A.id, "tap")), { kind: "close" })
  }
})

test("a finger first shows the card, and opens the sheet only on a second tap on the deputy its card was tapped for", () => {
  assert.deepEqual(wideTap(A, "touch", null), { kind: "peek", hit: A })
  assert.deepEqual(wideTap(A, "touch", card(B.id, "tap")), { kind: "peek", hit: A })
  assert.deepEqual(wideTap(A, "touch", card(A.id, "hover")), { kind: "peek", hit: A })
  assert.deepEqual(wideTap(A, "touch", card(A.id, "tap")), { kind: "open", id: A.id })
})

test("a finger beside every dot first puts the card away, then closes the sheet", () => {
  assert.deepEqual(wideTap(null, "touch", card(A.id, "tap")), { kind: "dismiss" })
  assert.deepEqual(wideTap(null, "touch", null), { kind: "close" })
})

test("on the phone a tap puts a deputy in the reader, and a second tap on the deputy it shows opens their sheet", () => {
  assert.deepEqual(phoneTap(A, null, null), { kind: "peek", hit: A })
  assert.deepEqual(phoneTap(A, card(B.id, "tap"), null), { kind: "peek", hit: A })
  assert.deepEqual(phoneTap(A, card(A.id, "tap"), null), { kind: "open", id: A.id })
  assert.deepEqual(phoneTap(A, { ...card(A.id, "tap"), visible: false }, null), { kind: "peek", hit: A })
})

test("on the phone a tap on a deputy while a sheet is open opens theirs at once", () => {
  assert.deepEqual(phoneTap(A, null, B.id), { kind: "open", id: A.id })
  assert.deepEqual(phoneTap(A, card(B.id, "tap"), B.id), { kind: "open", id: A.id })
})

test("on the phone a tap beside every dot puts the reader away, or closes the sheet that covers it", () => {
  assert.deepEqual(phoneTap(null, card(A.id, "tap"), null), { kind: "dismiss" })
  assert.deepEqual(phoneTap(null, { ...card(A.id, "tap"), visible: false }, null), { kind: "close" })
  assert.deepEqual(phoneTap(null, card(A.id, "tap"), A.id), { kind: "close" })
  assert.deepEqual(phoneTap(null, null, null), { kind: "close" })
})
