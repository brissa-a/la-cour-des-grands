import assert from "node:assert/strict"
import { test } from "node:test"
import { pillCentre, pillCentreOnStage, wholeViewLabel } from "./wholeView.ts"

test("the pill names the whole of the layout drawn", () => {
  assert.equal(wholeViewLabel("hemicycle"), "Revoir tout l'hémicycle")
  assert.equal(wholeViewLabel("columns"), "Revoir toutes les colonnes")
  assert.equal(wholeViewLabel("halfRings"), "Revoir tout le demi-cercle")
  assert.equal(wholeViewLabel("map"), "Revoir toute la carte")
})

const STAGE = { left: 0, right: 900 }

test("with nothing beside it, the pill is centred on the stage", () => {
  assert.equal(pillCentre(STAGE, [], 200), 450)
  assert.equal(pillCentre({ left: 100, right: 900 }, [], 200), 500)
})

test("the pill moves left only as far as it must to keep 8 px from what is beside it", () => {
  assert.equal(pillCentre(STAGE, [800, 700], 200), 450)
  assert.equal(pillCentre(STAGE, [558], 200), 450)
  assert.equal(pillCentre(STAGE, [557], 200), 449)
  assert.equal(pillCentre(STAGE, [800, 500], 200), 392)
})

test("the pill keeps 8 px from the stage's right margin when the stage is too narrow to centre it", () => {
  assert.equal(pillCentre({ left: 0, right: 300 }, [], 256), 148)
})

test("the pill keeps 16 px from the stage's left side, even over what is beside it", () => {
  assert.equal(pillCentre(STAGE, [200], 200), 116)
  assert.equal(pillCentre({ left: 50, right: 900 }, [200], 200), 166)
})

test("the controls, measured in the page, are taken in the stage beside the left panel, and the legend's column as placed in the stage", () => {
  const besidePanel = { stageLeft: 320, stageWidth: 900, legendLeft: null, width: 200 }
  assert.equal(pillCentreOnStage({ ...besidePanel, controlLefts: [] }), 450)
  assert.equal(pillCentreOnStage({ ...besidePanel, controlLefts: [1120, 820] }), 392)
  assert.equal(pillCentreOnStage({ ...besidePanel, controlLefts: [1120], legendLeft: 500 }), 392)
})
