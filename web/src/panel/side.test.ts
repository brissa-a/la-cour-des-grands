import assert from "node:assert/strict"
import { test } from "node:test"
import { besideSheet, CROWDED, figureRoom, toggled, unfolded } from "./side.ts"

const crowdedSheet = { sheetOpen: true, crowded: true }
const roomySheet = { sheetOpen: true, crowded: false }
const crowdedAlone = { sheetOpen: false, crowded: true }
const roomyAlone = { sheetOpen: false, crowded: false }

test("a panel folded to make room for the deputy sheet unfolds when the sheet closes, while one the reader folded stays folded", () => {
  assert.equal(besideSheet("open", crowdedSheet), "yielded")
  assert.equal(besideSheet("yielded", crowdedAlone), "open")
  assert.equal(besideSheet("yielded", roomySheet), "open")
  assert.equal(besideSheet("open", roomySheet), "open")
  assert.equal(besideSheet("folded", crowdedSheet), "folded")
  assert.equal(besideSheet("folded", crowdedAlone), "folded")
  assert.equal(besideSheet("yielded", crowdedSheet), "yielded")
})

test("the votes panel yields to the deputy sheet in windows that would leave the figure under 320 px beside its legend, as in the mockup", () => {
  assert.equal(figureRoom(1372), 320)
  assert.equal(figureRoom(1440), 388)
  assert.equal(CROWDED, "(max-width: 1371px)")
})

test("unfolding the panel, by its pill or to pick a vote, closes the deputy sheet whenever the two would leave the figure too narrow, and only then", () => {
  assert.deepEqual(unfolded(crowdedSheet), { side: "open", closesSheet: true })
  assert.deepEqual(unfolded(roomySheet), { side: "open", closesSheet: false })
  assert.deepEqual(unfolded(crowdedAlone), { side: "open", closesSheet: false })
  assert.deepEqual(unfolded(roomyAlone), { side: "open", closesSheet: false })
})

test("the fold button folds an open panel, beside the sheet or not, and unfolds a folded or yielded one, closing the sheet in a crowded window whoever folded it", () => {
  assert.deepEqual(toggled("open", crowdedSheet), { side: "folded", closesSheet: false })
  assert.deepEqual(toggled("open", roomyAlone), { side: "folded", closesSheet: false })
  assert.deepEqual(toggled("folded", crowdedSheet), { side: "open", closesSheet: true })
  assert.deepEqual(toggled("yielded", crowdedSheet), { side: "open", closesSheet: true })
  assert.deepEqual(toggled("folded", roomySheet), { side: "open", closesSheet: false })
})
