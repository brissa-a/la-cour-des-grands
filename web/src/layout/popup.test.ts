import assert from "node:assert/strict"
import { test } from "node:test"
import { popupTranslate, unzoomOf } from "./popup.ts"

const STAGE = { left: 0, top: 0, right: 1000, bottom: 800 }

const box = (left: number, top: number, width = 200, height = 100) => ({ left, top, right: left + width, bottom: top + height })

test("an open menu or note inside the stage, less 8 px, stays put", () => {
  assert.equal(popupTranslate(box(100, 100), STAGE, 1, []), "")
  assert.equal(popupTranslate(box(8, 8), STAGE, 1, []), "")
  assert.equal(popupTranslate(box(792, 692), STAGE, 1, []), "")
})

test("a menu or a note past any edge of the stage comes back 8 px inside it, on both axes at once", () => {
  assert.equal(popupTranslate(box(900, 100), STAGE, 1, []), "-108px 0px")
  assert.equal(popupTranslate(box(-50, 100), STAGE, 1, []), "58px 0px")
  assert.equal(popupTranslate(box(100, 750), STAGE, 1, []), "0px -58px")
  assert.equal(popupTranslate(box(100, -40), STAGE, 1, []), "0px 48px")
  assert.equal(popupTranslate(box(-3726, -2515), STAGE, 1, []), "3734px 2523px")
})

test("a menu larger than the stage keeps its start in, so its title stays readable", () => {
  assert.equal(popupTranslate(box(100, 100, 1100), STAGE, 1, []), "-92px 0px")
  assert.equal(popupTranslate(box(-100, 100, 1200), STAGE, 1, []), "108px 0px")
  assert.equal(popupTranslate(box(100, 100, 200, 900), STAGE, 1, []), "0px -92px")
})

test("the shift is set in the pixels of the popup's parent, which the zoom and the block's shrinking scale on the screen", () => {
  assert.equal(popupTranslate(box(900, 750), STAGE, 0.5, []), "-54px -29px")
  assert.equal(popupTranslate(box(900, 750), STAGE, 2, []), "-216px -116px")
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

const SEARCH = { left: 640, top: 12, right: 988, bottom: 72 }

test("a menu or a note reaching under the floating search is pushed left of it, 8 px clear", () => {
  assert.equal(popupTranslate(box(600, 40), STAGE, 1, [SEARCH]), "-168px 0px")
  assert.equal(popupTranslate(box(600, 40), STAGE, 2, [SEARCH]), "-336px 0px")
})

test("a menu 8 px under the floating search or left of it stays put, 7 px is too close", () => {
  assert.equal(popupTranslate(box(700, 80), STAGE, 1, [SEARCH]), "")
  assert.equal(popupTranslate(box(700, 79), STAGE, 1, [SEARCH]), "-268px 0px")
  assert.equal(popupTranslate(box(432, 20), STAGE, 1, [SEARCH]), "")
  assert.equal(popupTranslate(box(433, 20), STAGE, 1, [SEARCH]), "-1px 0px")
})

test("a menu brought down into the stage is then pushed left of the search it reaches", () => {
  assert.equal(popupTranslate(box(700, -40), STAGE, 1, [SEARCH]), "-268px 48px")
})

test("a menu wider than the room left of the search keeps its start in the stage", () => {
  assert.equal(popupTranslate(box(100, 20, 700), STAGE, 1, [SEARCH]), "-92px 0px")
})

test("the search joined to the sheet, beside the stage, moves nothing inside it", () => {
  assert.equal(popupTranslate(box(792, 8), STAGE, 1, [{ left: 1000, top: 0, right: 1380, bottom: 60 }]), "")
})

test("a cover ending left of a menu's start or at it moves nothing, however close; one over its start pushes the menu left of it", () => {
  const left = { left: 0, top: 0, right: 100, bottom: 60 }
  assert.equal(popupTranslate(box(107, 20), STAGE, 1, [left]), "")
  assert.equal(popupTranslate(box(101, 20), STAGE, 1, [left]), "")
  const middle = { left: 300, top: 0, right: 400, bottom: 60 }
  assert.equal(popupTranslate(box(400, 20), STAGE, 1, [middle]), "")
  assert.equal(popupTranslate(box(399, 20), STAGE, 1, [middle]), "-307px 0px")
})

test("a cover under a menu, 8 px away or more, moves nothing", () => {
  const under = { left: 640, top: 300, right: 988, bottom: 360 }
  assert.equal(popupTranslate(box(700, 192), STAGE, 1, [under]), "")
  assert.equal(popupTranslate(box(700, 193), STAGE, 1, [under]), "-268px 0px")
})

test("a menu brought into the stage is pushed left of the search it then reaches, from above, below or the right", () => {
  assert.equal(popupTranslate(box(700, -100), STAGE, 1, [SEARCH]), "-268px 108px")
  const low = { left: 640, top: 700, right: 988, bottom: 760 }
  assert.equal(popupTranslate(box(700, 750), STAGE, 1, [low]), "-268px -58px")
  assert.equal(popupTranslate(box(900, 20), STAGE, 1, [SEARCH]), "-468px 0px")
})
