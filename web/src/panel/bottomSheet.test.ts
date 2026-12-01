import assert from "node:assert/strict"
import { test } from "node:test"
import { deputyId } from "../data/deputyId.ts"
import type { Card } from "../preview/previewStore.ts"
import { escapeAction, raisedAfter, readerOf, type EscapeContext, type SheetEvent } from "./bottomSheet.ts"

const RAISING: readonly SheetEvent[] = ["search", "vote asked"]
const LOWERING: readonly SheetEvent[] = ["vote picked", "figure", "deputy", "escape"]

test("the sheet rises when its search takes the focus or the phrase asks for a vote, whether it was up or down", () => {
  for (const event of RAISING) for (const raised of [false, true]) assert.equal(raisedAfter(raised, event), true, event)
})

test("the sheet goes down once a vote is picked, the figure is tapped or asked for, a deputy sheet opens or Escape is pressed", () => {
  for (const event of LOWERING) for (const raised of [false, true]) assert.equal(raisedAfter(raised, event), false, event)
})

test("the handle raises a lowered sheet and lowers a raised one", () => {
  assert.equal(raisedAfter(false, "handle"), true)
  assert.equal(raisedAfter(true, "handle"), false)
})

const A = deputyId("PA1")
const tapped: Card = { id: A, geometry: null, visible: true, via: "tap" }

test("a deputy tapped on the figure takes the lowered sheet's place, while a raised sheet stays over them", () => {
  assert.equal(readerOf(tapped, false), A)
  assert.equal(readerOf(tapped, true), null)
})

test("no deputy takes the sheet's place before one is tapped or once their card is put away", () => {
  assert.equal(readerOf(null, false), null)
  assert.equal(readerOf({ ...tapped, visible: false }, false), null)
})

const phone = (raised: boolean, inSearch: EscapeContext["inSearch"] = null): EscapeContext => ({ screen: "phone", raised, inSearch })
const computer = (cardShown: boolean, inSearch: EscapeContext["inSearch"] = null): EscapeContext => ({ screen: "computer", cardShown, inSearch })

test("Escape lowers a raised sheet, even from its empty search, but leaves typed text for the browser to clear first", () => {
  assert.equal(escapeAction(phone(true)), "lower sheet")
  assert.equal(escapeAction(phone(true, "empty")), "lower sheet")
  assert.equal(escapeAction(phone(true, "typed")), "none")
})

test("on a phone with the sheet down, Escape closes the deputy sheet, but not from a search field", () => {
  assert.equal(escapeAction(phone(false)), "close deputy")
  assert.equal(escapeAction(phone(false, "empty")), "none")
  assert.equal(escapeAction(phone(false, "typed")), "none")
})

test("on a computer Escape first puts a shown card away, then closes the deputy sheet, and does nothing from a search field", () => {
  assert.equal(escapeAction(computer(true)), "dismiss card")
  assert.equal(escapeAction(computer(false)), "close deputy")
  for (const cardShown of [false, true]) {
    assert.equal(escapeAction(computer(cardShown, "empty")), "none")
    assert.equal(escapeAction(computer(cardShown, "typed")), "none")
  }
})

export const impossible: readonly EscapeContext[] = [
  // @ts-expect-error a computer has no bottom sheet to raise
  { screen: "computer", raised: true, cardShown: false, inSearch: null },
  // @ts-expect-error the phone's card sits in the reader, which Escape does not put away apart from the deputy sheet
  { screen: "phone", cardShown: true, inSearch: null },
]
