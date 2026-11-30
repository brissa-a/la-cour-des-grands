import assert from "node:assert/strict"
import { test } from "node:test"
import { deputyId } from "../data/deputyId.ts"
import type { Opens } from "./PreviewCard.tsx"
import type { Card, Via } from "./previewStore.ts"
import { wideTap } from "./tap.ts"

const A = { id: deputyId("PA1") }
const B = { id: deputyId("PA2") }
const card = (id: typeof A.id, via: Via): Card => ({ id, geometry: null, visible: true, via })

export const impossibleCards: readonly Card[] = [
  // @ts-expect-error a card says whether a finger or the pointer brought it
  { id: A.id, geometry: null, visible: true },
]

export const impossibleOpenings: readonly Opens[] = [
  // @ts-expect-error a card that opens the deputy sheet steps to the neighbours
  { kind: "panel" },
  // @ts-expect-error the embed's card opens the full site and has no neighbours to step to
  { kind: "site", onStep: () => {} },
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
