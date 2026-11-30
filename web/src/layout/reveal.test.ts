import assert from "node:assert/strict"
import { test } from "node:test"
import { focusReveal, revealShift, stepReveal } from "./reveal.ts"

const STAGE = { left: 300, top: 0, right: 1440, bottom: 800 }
const CONTROLS = { left: 1184, top: 620, right: 1424, bottom: 784 }

const word = (left: number, top: number, width = 120, height = 38) => ({ left, top, right: left + width, bottom: top + height })

test("a word already in the free area, clear of the controls, is not moved", () => {
  assert.equal(revealShift(word(500, 300), STAGE, [CONTROLS]), null)
  assert.equal(revealShift(word(316, 16), STAGE, [CONTROLS]), null)
})

test("a word off the stage comes 16 px inside its nearest edge, by the shortest way", () => {
  assert.deepEqual(revealShift(word(600, -400), STAGE, [CONTROLS]), { x: 0, y: 416 })
  assert.deepEqual(revealShift(word(200, 300), STAGE, [CONTROLS]), { x: 116, y: 0 })
  assert.deepEqual(revealShift(word(1500, 900), STAGE, []), { x: -196, y: -154 })
})

test("a word under the controls comes out 8 px clear of them, the shortest way", () => {
  assert.deepEqual(revealShift(word(1200, 700), STAGE, [CONTROLS]), { x: 0, y: -126 })
  assert.deepEqual(revealShift(word(1100, 700), STAGE, [CONTROLS]), { x: -44, y: 0 })
})

test("a word that would land on the controls once on the stage goes above them, nearer than beside them", () => {
  assert.deepEqual(revealShift(word(1500, 700), STAGE, [CONTROLS]), { x: -196, y: -126 })
})

test("a word as wide or as tall as the free area is shown whole, one wider or taller than half of it whole too", () => {
  assert.deepEqual(revealShift(word(2000, 300, 1108), STAGE, []), { x: -1684, y: 0 })
  assert.deepEqual(revealShift(word(600, 2000, 100, 768), STAGE, []), { x: 0, y: -1984 })
  assert.deepEqual(revealShift(word(1500, 300, 700), STAGE, []), { x: -776, y: 0 })
})

test("a word wider or taller than the free area shows its start, half the free area long, from either side", () => {
  assert.deepEqual(revealShift(word(-2000, 300, 3000), STAGE, []), { x: 2316, y: 0 })
  assert.deepEqual(revealShift(word(2000, 300, 3000), STAGE, []), { x: -1130, y: 0 })
  assert.deepEqual(revealShift(word(300, -900, 100, 2000), STAGE, []), { x: 16, y: 916 })
  assert.deepEqual(revealShift(word(600, 1000, 100, 2000), STAGE, []), { x: 0, y: -600 })
  assert.deepEqual(revealShift(word(2000, 300, 1500), STAGE, []), { x: -1130, y: 0 })
  assert.deepEqual(revealShift(word(600, 1000, 100, 790), STAGE, []), { x: 0, y: -600 })
})

test("a word that nothing clears is still brought on the stage whole, over what stays there", () => {
  const everywhere = { left: 0, top: 0, right: 2000, bottom: 1000 }
  assert.deepEqual(revealShift(word(600, -400), STAGE, [everywhere]), { x: 0, y: 416 })
  assert.deepEqual(revealShift(word(1500, 900), STAGE, [everywhere]), { x: -196, y: -154 })
})

const BOX = { left: 600, top: 300, right: 700, bottom: 400 }

test("a word less than 8 px from any side of an obstacle moves just far enough to be 8 px from it", () => {
  assert.deepEqual(revealShift(word(704, 350, 100, 20), STAGE, [BOX]), { x: 4, y: 0 })
  assert.deepEqual(revealShift(word(496, 350, 100, 20), STAGE, [BOX]), { x: -4, y: 0 })
  assert.deepEqual(revealShift(word(620, 404, 40, 20), STAGE, [BOX]), { x: 0, y: 4 })
  assert.deepEqual(revealShift(word(620, 276, 40, 20), STAGE, [BOX]), { x: 0, y: -4 })
})

test("a word on an obstacle leaves it by its nearest side, right or below too", () => {
  assert.deepEqual(revealShift(word(650, 320, 100, 38), STAGE, [BOX]), { x: 58, y: 0 })
  assert.deepEqual(revealShift(word(650, 380, 100, 38), STAGE, [{ ...BOX, right: 900 }]), { x: 0, y: 28 })
})

test("a word as near to either side of an obstacle leaves it upwards", () => {
  assert.deepEqual(revealShift(word(600, 340, 100, 20), STAGE, [BOX]), { x: 0, y: -68 })
})

test("only a word reached with the keyboard while the figure is zoomed is revealed, not one clicked or one on the whole figure", () => {
  const target = word(600, -400)
  assert.deepEqual(focusReveal(true, { target, byKeyboard: true }, STAGE, [CONTROLS]), { x: 0, y: 416 })
  assert.equal(focusReveal(true, { target, byKeyboard: false }, STAGE, [CONTROLS]), null)
  assert.equal(focusReveal(false, { target, byKeyboard: true }, STAGE, [CONTROLS]), null)
})

test("an overlay with no width or no height, like an empty bottom strip, does not push a word aside", () => {
  const target = word(500, 300)
  const flat = { left: 400, top: 320, right: 800, bottom: 320 }
  const thin = { left: 540, top: 200, right: 540, bottom: 400 }
  assert.equal(focusReveal(true, { target, byKeyboard: true }, STAGE, [CONTROLS, flat, thin]), null)
  assert.deepEqual(focusReveal(true, { target, byKeyboard: true }, STAGE, [CONTROLS, { ...flat, bottom: 321 }]), { x: 0, y: -26 })
})

test("a deputy stepped to off the zoomed view, ring included, comes 16 px inside the stage and clear of the controls; on the whole figure it stays", () => {
  assert.deepEqual(stepReveal(true, { x: 1500, y: 400, radius: 10 }, STAGE, [CONTROLS]), { x: -86, y: 0 })
  assert.deepEqual(stepReveal(true, { x: 500, y: -20, radius: 10 }, STAGE, [CONTROLS]), { x: 0, y: 46 })
  assert.deepEqual(stepReveal(true, { x: 290, y: 400, radius: 10 }, STAGE, [CONTROLS]), { x: 36, y: 0 })
  assert.deepEqual(stepReveal(true, { x: 1200, y: 640, radius: 10 }, STAGE, [CONTROLS]), { x: -34, y: 0 })
  assert.equal(stepReveal(true, { x: 500, y: 400, radius: 10 }, STAGE, [CONTROLS]), null)
  assert.equal(stepReveal(false, { x: 1500, y: 400, radius: 10 }, STAGE, [CONTROLS]), null)
})
