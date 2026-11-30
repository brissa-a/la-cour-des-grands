import assert from "node:assert/strict"
import { test } from "node:test"
import { besideSheet, CROWDED, figureRoom, toggled, unfoldClosesSheet } from "./side.ts"

test("a panel folded to make room for the deputy sheet unfolds when the sheet closes, while one the reader folded stays folded", () => {
  assert.equal(besideSheet("open", true, true), "yielded")
  assert.equal(besideSheet("yielded", false, true), "open")
  assert.equal(besideSheet("yielded", true, false), "open")
  assert.equal(besideSheet("open", true, false), "open")
  assert.equal(besideSheet("folded", true, true), "folded")
  assert.equal(besideSheet("folded", false, true), "folded")
  assert.equal(besideSheet("yielded", true, true), "yielded")
})

test("the votes panel yields to the deputy sheet in windows that would leave the figure under 320 px beside its legend, as in the mockup", () => {
  assert.equal(figureRoom(1372), 320)
  assert.equal(figureRoom(1440), 388)
  assert.equal(CROWDED, "(max-width: 1371px)")
})

test("the fold button opens a folded or yielded panel and folds an open one", () => {
  assert.deepEqual([toggled("open"), toggled("folded"), toggled("yielded")], ["folded", "open", "open"])
})

test("unfolding the panel, by its pill or to pick a vote, closes the deputy sheet only when the panel had yielded its room to it", () => {
  assert.deepEqual([unfoldClosesSheet("yielded"), unfoldClosesSheet("open"), unfoldClosesSheet("folded")], [true, false, false])
})
