import assert from "node:assert/strict"
import { test } from "node:test"
import { popupTranslate, unzoomOf } from "./popup.ts"

const STAGE = { left: 0, top: 0, right: 1000, bottom: 800 }

const box = (left: number, top: number, width = 200, height = 100) => ({ left, top, right: left + width, bottom: top + height })

test("an open menu or note inside the stage, less 8 px, stays put", () => {
  assert.equal(popupTranslate(box(100, 100), STAGE, 1), "")
  assert.equal(popupTranslate(box(8, 8), STAGE, 1), "")
  assert.equal(popupTranslate(box(792, 692), STAGE, 1), "")
})

test("a menu or a note past any edge of the stage comes back 8 px inside it, on both axes at once", () => {
  assert.equal(popupTranslate(box(900, 100), STAGE, 1), "-108px 0px")
  assert.equal(popupTranslate(box(-50, 100), STAGE, 1), "58px 0px")
  assert.equal(popupTranslate(box(100, 750), STAGE, 1), "0px -58px")
  assert.equal(popupTranslate(box(100, -40), STAGE, 1), "0px 48px")
  assert.equal(popupTranslate(box(-3726, -2515), STAGE, 1), "3734px 2523px")
})

test("a menu larger than the stage keeps its start in, so its title stays readable", () => {
  assert.equal(popupTranslate(box(100, 100, 1100), STAGE, 1), "-92px 0px")
  assert.equal(popupTranslate(box(-100, 100, 1200), STAGE, 1), "108px 0px")
  assert.equal(popupTranslate(box(100, 100, 200, 900), STAGE, 1), "0px -92px")
})

test("the shift is set in the pixels of the popup's parent, which the zoom and the block's shrinking scale on the screen", () => {
  assert.equal(popupTranslate(box(900, 750), STAGE, 0.5), "-54px -29px")
  assert.equal(popupTranslate(box(900, 750), STAGE, 2), "-216px -116px")
})

test("the texts' unzoom is read from its css property, and one unset or broken counts as no zoom", () => {
  assert.equal(unzoomOf("0.30084"), 0.30084)
  assert.equal(unzoomOf(" 2"), 2)
  assert.equal(unzoomOf(""), 1)
  assert.equal(unzoomOf("abc"), 1)
  assert.equal(unzoomOf("0"), 1)
  assert.equal(unzoomOf("-0.5"), 1)
  assert.equal(unzoomOf("Infinity"), 1)
})
