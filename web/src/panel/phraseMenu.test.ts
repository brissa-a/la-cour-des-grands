import assert from "node:assert/strict"
import { test } from "node:test"
import { FEATURES, readerOf } from "./fixtures.test.ts"
import type { PhraseOption } from "./phrase.ts"
import { menuKey, openingFocus, shiftInto } from "./phraseMenu.ts"
import { panelRows } from "./rows.ts"

const OFFER = panelRows({ features: FEATURES, order: [], reading: readerOf([]), chosen: null, votes: null, screen: "desktop" })[0]?.color[0] ?? assert.fail("no colour offer")

const on = (label: string, checked = false): PhraseOption => ({ kind: "offer", label, why: null, checked, offer: OFFER })
const off = (label: string): PhraseOption => ({ kind: "off", label, why: "impossible en demi-cercle" })

const MENU = [off("a"), on("b"), off("c"), on("d"), on("e"), off("f")]

const moves = (focused: number | null, key: string) => menuKey(MENU, focused, key)

test("an opened menu focuses its checked option, else its first one that can be picked, and nothing when none can", () => {
  assert.equal(openingFocus([on("a"), on("b", true)]), 1)
  assert.equal(openingFocus(MENU), 1)
  assert.equal(openingFocus([off("a")]), null)
  assert.equal(openingFocus([]), null)
})

test("the arrow keys step through the options that can be picked, wrapping at both ends and skipping the greyed ones", () => {
  assert.deepEqual(moves(1, "ArrowDown"), { kind: "focus", index: 3 })
  assert.deepEqual(moves(4, "ArrowDown"), { kind: "focus", index: 1 })
  assert.deepEqual(moves(3, "ArrowUp"), { kind: "focus", index: 1 })
  assert.deepEqual(moves(1, "ArrowUp"), { kind: "focus", index: 4 })
})

test("with no option focused, down goes to the first that can be picked and up to the last", () => {
  assert.deepEqual(moves(null, "ArrowDown"), { kind: "focus", index: 1 })
  assert.deepEqual(moves(null, "ArrowUp"), { kind: "focus", index: 4 })
})

test("Home and End go to the first and last options that can be picked", () => {
  assert.deepEqual(moves(3, "Home"), { kind: "focus", index: 1 })
  assert.deepEqual(moves(3, "End"), { kind: "focus", index: 4 })
})

test("Escape closes the menu, other keys leave it to the browser, and a menu with nothing to pick moves nowhere", () => {
  assert.deepEqual(moves(3, "Escape"), { kind: "close" })
  assert.deepEqual(menuKey([off("a")], null, "Escape"), { kind: "close" })
  assert.deepEqual(moves(3, "Enter"), { kind: "none" })
  assert.deepEqual(moves(3, "Tab"), { kind: "none" })
  for (const key of ["ArrowDown", "ArrowUp", "Home", "End"]) assert.deepEqual(menuKey([off("a")], null, key), { kind: "none" })
})

test("a menu that runs past the stage edge, less its margin, is shifted back in, and one that fits stays put", () => {
  const stage = { left: 0, right: 1000 }
  assert.equal(shiftInto({ left: 100, right: 300 }, stage, 8), 0)
  assert.equal(shiftInto({ left: 792, right: 992 }, stage, 8), 0)
  assert.equal(shiftInto({ left: 900, right: 1100 }, stage, 8), -108)
  assert.equal(shiftInto({ left: -50, right: 150 }, stage, 8), 58)
  assert.equal(shiftInto({ left: 4, right: 204 }, { left: 0, right: 1000 }, 8), 4)
})

test("a menu wider than the stage keeps its left edge in, so its title stays readable", () => {
  assert.equal(shiftInto({ left: 100, right: 1200 }, { left: 0, right: 1000 }, 8), -92)
  assert.equal(shiftInto({ left: -100, right: 1100 }, { left: 0, right: 1000 }, 8), 108)
})
