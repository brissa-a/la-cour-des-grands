import assert from "node:assert/strict"
import { test } from "node:test"
import { fitBlock, sameBlock, type Block } from "./block.ts"

const AREA = { left: 16, top: 16, right: 1044, bottom: 816 }

test("in a wide area the figure takes the width left beside the 240 px legend, and the block is centred in height", () => {
  assert.deepEqual(fitBlock({ area: AREA, ratio: 1.5, phraseHeight: 76, legendHeight: 330 }), {
    figure: { left: 16, top: 204, right: 784, bottom: 716 },
    phrase: { left: 16, top: 116, width: 768 },
    legend: { left: 804, top: 204 },
  })
})

test("in a low area the figure takes the height left under the phrase, and the block is centred in width", () => {
  assert.deepEqual(fitBlock({ area: { left: 0, top: 0, right: 1400, bottom: 500 }, ratio: 1.5, phraseHeight: 76, legendHeight: 330 }), {
    figure: { left: 261, top: 88, right: 879, bottom: 500 },
    phrase: { left: 261, top: 0, width: 618 },
    legend: { left: 899, top: 88 },
  })
})

test("a legend taller than the figure centres the block on itself, up to the area's height", () => {
  const tall = fitBlock({ area: AREA, ratio: 3, phraseHeight: 76, legendHeight: 400 })
  assert.deepEqual(tall.phrase, { left: 16, top: 172, width: 768 })
  assert.deepEqual(tall.legend, { left: 804, top: 260 })
  const taller = fitBlock({ area: AREA, ratio: 3, phraseHeight: 76, legendHeight: 2000 })
  assert.deepEqual(taller.phrase, { left: 16, top: 16, width: 768 })
})

test("a crowded area still gets a figure 200 px wide, from its top left corner", () => {
  assert.deepEqual(fitBlock({ area: { left: 10, top: 20, right: 310, bottom: 120 }, ratio: 2, phraseHeight: 76, legendHeight: 100 }), {
    figure: { left: 10, top: 108, right: 210, bottom: 208 },
    phrase: { left: 10, top: 20, width: 200 },
    legend: { left: 230, top: 108 },
  })
})

test("a block is the same only when every side of every part is", () => {
  const block: Block = { figure: { left: 1, top: 2, right: 3, bottom: 4 }, phrase: { left: 5, top: 6, width: 7 }, legend: { left: 8, top: 9 } }
  assert.ok(sameBlock(block, { ...block }))
  assert.ok(sameBlock(null, null))
  assert.ok(!sameBlock(block, null))
  assert.ok(!sameBlock(null, block))
  const moved: Block[] = [
    { ...block, figure: { ...block.figure, left: 0 } },
    { ...block, figure: { ...block.figure, top: 0 } },
    { ...block, figure: { ...block.figure, right: 0 } },
    { ...block, figure: { ...block.figure, bottom: 0 } },
    { ...block, phrase: { ...block.phrase, left: 0 } },
    { ...block, phrase: { ...block.phrase, top: 0 } },
    { ...block, phrase: { ...block.phrase, width: 0 } },
    { ...block, legend: { ...block.legend, left: 0 } },
    { ...block, legend: { ...block.legend, top: 0 } },
  ]
  for (const other of moved) assert.ok(!sameBlock(block, other), JSON.stringify(other))
})
