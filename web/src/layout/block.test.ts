import assert from "node:assert/strict"
import { test } from "node:test"
import { blockOnStage, fitBlock, fitHistory, heldFit, sameFit, settledFit, type Block, type Fit, type Shown } from "./block.ts"

const AREA = { left: 16, top: 16, right: 1044, bottom: 816 }
const OFF_STAGE = { left: -100, top: -100, right: -90, bottom: -90 }

test("in a wide area the figure takes the width left beside the 240 px legend, and the block is centred in height", () => {
  assert.deepEqual(fitBlock({ area: AREA, ratio: 1.5, phraseHeight: 76, legendHeight: 330 }, []), {
    scale: 1,
    figure: { left: 16, top: 204, right: 784, bottom: 716 },
    phrase: { left: 16, top: 116, width: 768 },
    legend: { left: 804, top: 204 },
  })
})

test("in a low area the figure takes the height left under the phrase, and the block is centred in width", () => {
  assert.deepEqual(fitBlock({ area: { left: 0, top: 0, right: 1400, bottom: 500 }, ratio: 1.5, phraseHeight: 76, legendHeight: 330 }, []), {
    scale: 1,
    figure: { left: 261, top: 88, right: 879, bottom: 500 },
    phrase: { left: 261, top: 0, width: 618 },
    legend: { left: 899, top: 88 },
  })
})

test("a legend taller than the figure centres the block on itself", () => {
  const tall = fitBlock({ area: AREA, ratio: 3, phraseHeight: 76, legendHeight: 400 }, [])
  assert.equal(tall.scale, 1)
  assert.deepEqual(tall.phrase, { left: 16, top: 172, width: 768 })
  assert.deepEqual(tall.legend, { left: 804, top: 260 })
})

test("a legend exactly as tall as the room under the phrase keeps the texts at their size", () => {
  assert.deepEqual(fitBlock({ area: { left: 0, top: 0, right: 1400, bottom: 418 }, ratio: 1.5, phraseHeight: 76, legendHeight: 330 }, []), {
    scale: 1,
    figure: { left: 323, top: 88, right: 818, bottom: 418 },
    phrase: { left: 323, top: 0, width: 495 },
    legend: { left: 838, top: 88 },
  })
})

test("a legend a little taller than the area shrinks the block by the first step of its texts that fits", () => {
  assert.deepEqual(fitBlock({ area: { left: 16, top: 16, right: 970, bottom: 552 }, ratio: 1.5, phraseHeight: 76, legendHeight: 520 }, []), {
    scale: 0.85,
    figure: { left: 37, top: 92, right: 728, bottom: 552 },
    phrase: { left: 37, top: 17, width: 691 / 0.85 },
    legend: { left: 745, top: 92 },
  })
})

test("a legend far taller than the area shrinks the whole block, texts included, to the area's height", () => {
  assert.deepEqual(fitBlock({ area: AREA, ratio: 3, phraseHeight: 76, legendHeight: 2000 }, []), {
    scale: 800 / 2088,
    figure: { left: 16, top: 50, right: 944, bottom: 359 },
    phrase: { left: 16, top: 16, width: 928 / (800 / 2088) },
    legend: { left: 952, top: 50 },
  })
})

test("the texts shrink a step rather than leave the figure under three quarters of the width it gets with the smallest texts", () => {
  const block = fitBlock({ area: { left: 0, top: 0, right: 1000, bottom: 420 }, ratio: 2, phraseHeight: 288, legendHeight: 100 }, [])
  assert.equal(block.scale, 0.95)
  assert.deepEqual(block.figure, { left: 242, top: 285, right: 512, bottom: 420 })
  assert.deepEqual(block.legend, { left: 531, top: 285 })
  assert.equal(fitBlock({ area: { left: 0, top: 0, right: 5000, bottom: 250 }, ratio: 4, phraseHeight: 188, legendHeight: 40 }, []).scale, 0.95)
})

test("a long phrase over a low area shrinks the texts until the figure under it is 200 px wide", () => {
  const block = fitBlock({ area: { left: 0, top: 0, right: 1400, bottom: 300 }, ratio: 1.5, phraseHeight: 238, legendHeight: 100 }, [])
  assert.equal(block.scale, (300 - 200 / 1.5) / 250)
  assert.equal(block.figure.right - block.figure.left, 200)
})

test("too narrow for the 240 px legend, the block keeps a figure 200 px wide and shrinks its texts, down to a quarter of their size", () => {
  const narrow = fitBlock({ area: { left: 0, top: 0, right: 400, bottom: 800 }, ratio: 1.5, phraseHeight: 76, legendHeight: 330 }, [])
  assert.equal(narrow.scale, 200 / 260)
  assert.deepEqual(narrow.figure, { left: 0, top: 307, right: 200, bottom: 440 })
  assert.deepEqual(narrow.legend, { left: 215, top: 307 })
  const quarter = fitBlock({ area: { left: 16, top: 16, right: 281, bottom: 816 }, ratio: 1.5, phraseHeight: 228, legendHeight: 330 }, [])
  assert.equal(quarter.scale, 0.25)
  assert.deepEqual(quarter.figure, { left: 16, top: 380, right: 216, bottom: 513 })
})

test("narrower still, the block of the 200 px figure shrinks whole, figure included, to the area's width or height", () => {
  assert.deepEqual(fitBlock({ area: { left: 16, top: 16, right: 280, bottom: 816 }, ratio: 1.5, phraseHeight: 228, legendHeight: 330 }, []), {
    scale: 264 / 460,
    figure: { left: 16, top: 390, right: 130, bottom: 466 },
    phrase: { left: 16, top: 252, width: 114 / (264 / 460) },
    legend: { left: 141, top: 390 },
  })
  assert.deepEqual(fitBlock({ area: { left: 10, top: 20, right: 310, bottom: 120 }, ratio: 2, phraseHeight: 76, legendHeight: 40 }, []), {
    scale: 100 / 188,
    figure: { left: 38, top: 67, right: 144, bottom: 120 },
    phrase: { left: 38, top: 20, width: 106 / (100 / 188) },
    legend: { left: 155, top: 67 },
  })
})

test("the block is fitted in the stage's own coordinates, clear of the overlays and 16 px from its edges", () => {
  const stage = { left: 380, top: 56, right: 1440, bottom: 956 }
  const bottomBar = { left: 396, top: 900, right: 1424, bottom: 940 }
  const measures = { ratio: 1.5, phraseHeight: 76, legendHeight: 330 }
  assert.deepEqual(blockOnStage(stage, [bottomBar], measures, [OFF_STAGE], null)?.block, fitBlock({ area: { left: 16, top: 16, right: 1044, bottom: 828 }, ...measures }, []))
  assert.equal(blockOnStage({ left: 380, top: 56, right: 412, bottom: 956 }, [], measures, [OFF_STAGE], null), null)
})

const TALL = { ratio: 1.5, phraseHeight: 76, legendHeight: 330 }

test("the controls are an obstacle in the stage's own coordinates", () => {
  const stage = { left: 380, top: 56, right: 1440, bottom: 956 }
  const controls = { left: 1184, top: 700, right: 1424, bottom: 844 }
  assert.deepEqual(blockOnStage(stage, [], TALL, [controls], null)?.block, fitBlock({ area: { left: 16, top: 16, right: 1044, bottom: 884 }, ...TALL }, [{ left: 804, top: 644, right: 1044, bottom: 788 }]))
})

test("every obstacle counts, each in the stage's own coordinates", () => {
  const stage = { left: 380, top: 56, right: 1440, bottom: 956 }
  const controls = { left: 1184, top: 700, right: 1424, bottom: 844 }
  const search = { left: 1072, top: 68, right: 1428, bottom: 300 }
  const fit = blockOnStage(stage, [], TALL, [controls, search], null)?.block
  assert.deepEqual(fit, fitBlock({ area: { left: 16, top: 16, right: 1044, bottom: 884 }, ...TALL }, [{ left: 804, top: 644, right: 1044, bottom: 788 }, { left: 692, top: 12, right: 1048, bottom: 244 }]))
  assert.notDeepEqual(fit, blockOnStage(stage, [], TALL, [controls], null)?.block)
})

const WIDE_STAGE = { left: 380, top: 56, right: 1440, bottom: 876 }
const BESIDE_SHEET = { ...WIDE_STAGE, right: 1060 }
const LONG_LEGEND = { ratio: 1.5, phraseHeight: 76, legendHeight: 420 }
const CONTROLS = { left: 1184, top: 636, right: 1424, bottom: 764 }
const CONTROLS_ZOOMED = { ...CONTROLS, top: 596 }

function fitted(stage: typeof WIDE_STAGE, controls: typeof CONTROLS, held: Fit | null): Fit {
  const fit = blockOnStage(stage, [], LONG_LEGEND, [controls], held)
  assert.ok(fit)
  return fit
}

function share(start: number, end: number, areaStart: number, areaEnd: number): number {
  return (start - areaStart) / (areaEnd - areaStart - (end - start))
}

test("while the figure is zoomed the block stays where it was, though the controls change", () => {
  const before = fitted(WIDE_STAGE, CONTROLS, null)
  assert.notDeepEqual(fitted(WIDE_STAGE, CONTROLS_ZOOMED, null).block, before.block)
  assert.deepEqual(fitted(WIDE_STAGE, CONTROLS_ZOOMED, before), before)
})

test("a block held while zoomed keeps its size and its share of the free area's slack when the area changes", () => {
  const before = fitted(WIDE_STAGE, CONTROLS, null)
  const taller = { ...WIDE_STAGE, bottom: 1076 }
  assert.deepEqual(before.extent, { left: 16, top: 63, right: 1044, bottom: 663 })
  assert.equal(share(63, 663, before.area.top, before.area.bottom), 0.25)
  const after = fitted(taller, CONTROLS_ZOOMED, before)
  const down = 16 + Math.round((after.area.bottom - after.area.top - 600) * 0.25) - 63
  assert.deepEqual(after.block, {
    scale: before.block.scale,
    figure: { ...before.block.figure, top: before.block.figure.top + down, bottom: before.block.figure.bottom + down },
    phrase: { ...before.block.phrase, top: before.block.phrase.top + down },
    legend: { ...before.block.legend, top: before.block.legend.top + down },
  })
  assert.deepEqual(after.extent, { ...before.extent, top: 63 + down, bottom: 663 + down })
  assert.deepEqual(fitted(taller, CONTROLS_ZOOMED, after), after)
  assert.equal(down, 50)
})

test("a held block as wide as its area stays centred on the area left beside an opened sheet", () => {
  const before = fitted(WIDE_STAGE, CONTROLS, null)
  assert.equal(before.extent.right - before.extent.left, before.area.right - before.area.left)
  const after = fitted(BESIDE_SHEET, CONTROLS_ZOOMED, before)
  assert.equal(after.extent.left - after.area.left, after.area.right - after.extent.right)
  assert.equal(after.block.figure.left - before.block.figure.left, after.extent.left - before.extent.left)
  assert.equal(after.block.legend.left - before.block.legend.left, after.extent.left - before.extent.left)
  assert.equal(after.block.phrase.left - before.block.phrase.left, after.extent.left - before.extent.left)
  assert.equal(after.block.figure.right - before.block.figure.right, after.extent.left - before.extent.left)
  assert.deepEqual([after.block.figure.top, after.block.legend.top, after.block.phrase.top], [before.block.figure.top, before.block.legend.top, before.block.phrase.top])
})

test("a block is held from the first measure once zoomed until the figure is whole again", () => {
  const shown = fitted(WIDE_STAGE, CONTROLS, null)
  const earlier = fitted(BESIDE_SHEET, CONTROLS, null)
  assert.equal(heldFit(true, null, shown), shown)
  assert.equal(heldFit(true, earlier, shown), earlier)
  assert.equal(heldFit(false, earlier, shown), null)
})

test("a block clear of the obstacles stays centred", () => {
  const clear = { left: 900, top: 760, right: 1040, bottom: 816 }
  assert.deepEqual(fitBlock({ area: AREA, ...TALL }, [clear]), fitBlock({ area: AREA, ...TALL }, []))
})

test("a block whose legend would meet the controls under it slides up, at the same size, 8 px clear of them", () => {
  const area = { left: 0, top: 0, right: 1100, bottom: 800 }
  const centred = fitBlock({ area, ...TALL }, [])
  const controls = { left: 860, top: 500, right: 1080, bottom: 640 }
  assert.deepEqual(centred.legend, { left: 860, top: 164 })
  assert.deepEqual(fitBlock({ area, ...TALL }, [controls]), {
    scale: 1,
    figure: { left: 0, top: 145, right: 840, bottom: 705 },
    phrase: { left: 0, top: 57, width: 840 },
    legend: { left: 860, top: 145 },
  })
})

test("a legend's foot narrower than its rows may come down beside the controls, its rows keeping 8 px over them", () => {
  const area = { left: 0, top: 0, right: 1100, bottom: 800 }
  const centred = fitBlock({ area, ...TALL }, [])
  const zoomButtons = { left: 1040, top: 470, right: 1076, bottom: 640 }
  assert.deepEqual(centred.legend, { left: 860, top: 164 })
  assert.notDeepEqual(fitBlock({ area, ...TALL }, [zoomButtons]), centred)
  const footed = (width: number, height: number) => fitBlock({ area, ...TALL, legendFoot: { width, height } }, [zoomButtons])
  assert.deepEqual(footed(164, 40), centred)
  assert.deepEqual(footed(164, 24), centred)
  assert.notDeepEqual(footed(164, 23), centred)
  assert.deepEqual(footed(172, 40), centred)
  assert.notDeepEqual(footed(173, 40), centred)
})

test("a shrunk block shrinks its legend's foot with it", () => {
  const area = { left: 0, top: 0, right: 900, bottom: 540 }
  const measures = { ratio: 1.5, phraseHeight: 76, legendHeight: 520 }
  const shrunk = fitBlock({ area, ...measures }, [])
  assert.ok(shrunk.scale < 1, JSON.stringify(shrunk))
  const rowsBottom = (footHeight: number) => shrunk.legend.top + shrunk.scale * (measures.legendHeight - footHeight - 8)
  const footLeft = shrunk.legend.left
  const under = (footHeight: number, footWidth: number) => ({ left: footLeft + shrunk.scale * footWidth + 8, top: rowsBottom(footHeight) + 8, right: 900, bottom: 540 })
  const footed = { area, ...measures, legendFoot: { width: 164, height: 60 } }
  assert.deepEqual(fitBlock(footed, [under(60, 164)]), shrunk)
  assert.notDeepEqual(fitBlock(footed, [{ ...under(60, 164), top: under(60, 164).top - 1 }]), shrunk)
  assert.notDeepEqual(fitBlock({ area, ...measures }, [under(60, 164)]), shrunk)
})

test("a block slides sideways when sliding up or down cannot clear an obstacle as tall as the area", () => {
  const area = { left: 0, top: 0, right: 1400, bottom: 600 }
  const centred = fitBlock({ area, ...TALL }, [])
  const pillar = { left: 1200, top: 0, right: 1300, bottom: 600 }
  const slid = fitBlock({ area, ...TALL }, [pillar])
  assert.equal(slid.scale, centred.scale)
  assert.deepEqual(slid.figure.right - slid.figure.left, centred.figure.right - centred.figure.left)
  assert.ok(slid.legend.left + 240 <= pillar.left - 8, JSON.stringify(slid))
  assert.equal(slid.figure.top, centred.figure.top)
})

test("when no slide clears the obstacles, the block is fitted again in the area left above those in its way", () => {
  const area = { left: 0, top: 0, right: 1100, bottom: 800 }
  const wide = { left: 0, top: 600, right: 1100, bottom: 700 }
  const lower = { left: 0, top: 650, right: 1100, bottom: 700 }
  const aside = { left: 1200, top: 100, right: 1300, bottom: 200 }
  assert.deepEqual(fitBlock({ area, ...TALL }, [lower, wide, aside]), fitBlock({ area: { ...area, bottom: 592 }, ...TALL }, []))
})

test("an obstacle reaching the top of the area, 8 px included, leaves the block centred", () => {
  const area = { left: 0, top: 0, right: 1100, bottom: 800 }
  const centred = fitBlock({ area, ...TALL }, [])
  assert.deepEqual(fitBlock({ area, ...TALL }, [{ left: 0, top: 8, right: 1100, bottom: 2000 }]), centred)
  assert.deepEqual(fitBlock({ area, ...TALL }, [{ left: 0, top: 600, right: 1100, bottom: 700 }, { left: -10, top: -10, right: 1110, bottom: 810 }]), centred)
})

test("a block keeps 8 px from an obstacle: 8 px away is clear, 7 px away is not", () => {
  const area = { left: 0, top: 0, right: 1400, bottom: 500 }
  const centred = fitBlock({ area, ...TALL }, [])
  const beside = (gap: number) => ({ left: centred.legend.left + 240 + gap, top: 0, right: 1400, bottom: 500 })
  assert.deepEqual(fitBlock({ area, ...TALL }, [beside(8)]), centred)
  assert.notDeepEqual(fitBlock({ area, ...TALL }, [beside(7)]), centred)
  const below = (gap: number) => ({ left: 0, top: centred.figure.bottom + gap, right: 1400, bottom: 900 })
  assert.deepEqual(fitBlock({ area, ...TALL }, [below(8)]), centred)
  assert.notDeepEqual(fitBlock({ area, ...TALL }, [below(7)]), centred)
  const before = (gap: number) => ({ left: 0, top: 0, right: centred.figure.left - gap, bottom: 500 })
  assert.deepEqual(fitBlock({ area, ...TALL }, [before(8)]), centred)
  assert.notDeepEqual(fitBlock({ area, ...TALL }, [before(7)]), centred)
})

test("a block keeps 8 px under an obstacle over it", () => {
  const area = { left: 0, top: 0, right: 1100, bottom: 800 }
  const centred = fitBlock({ area, ...TALL }, [])
  const over = (gap: number) => ({ left: 0, top: -100, right: 1100, bottom: centred.phrase.top - gap })
  assert.deepEqual(fitBlock({ area, ...TALL }, [over(8)]), centred)
  assert.notDeepEqual(fitBlock({ area, ...TALL }, [over(7)]), centred)
})

test("an obstacle over the phrase alone moves the block", () => {
  const area = { left: 0, top: 0, right: 1400, bottom: 600 }
  const centred = fitBlock({ area, ...TALL }, [])
  const overPhrase = { left: centred.phrase.left + 10, top: centred.phrase.top + 10, right: centred.phrase.left + 20, bottom: centred.phrase.top + 20 }
  assert.notDeepEqual(fitBlock({ area, ...TALL }, [overPhrase]), centred)
})

test("an obstacle taller than the area, which nothing clears, leaves the block centred", () => {
  const area = { left: 0, top: 0, right: 1100, bottom: 800 }
  const everywhere = { left: -10, top: -10, right: 1110, bottom: 810 }
  assert.deepEqual(fitBlock({ area, ...TALL }, [everywhere]), fitBlock({ area, ...TALL }, []))
})

test("a fit is the same only when its block's scale, every side of every part, its extent and its part on the stage are", () => {
  const block: Block = { scale: 1, figure: { left: 1, top: 2, right: 3, bottom: 4 }, phrase: { left: 5, top: 6, width: 7 }, legend: { left: 8, top: 9 } }
  const rect = { left: 1, top: 2, right: 3, bottom: 4 }
  const fit: Fit = { block, area: rect, extent: rect, seen: rect }
  assert.ok(sameFit(fit, { ...fit, block: { ...block }, area: { ...rect, left: 0 } }))
  assert.ok(sameFit(null, null))
  assert.ok(!sameFit(fit, null))
  assert.ok(!sameFit(null, fit))
  const moved: Block[] = [
    { ...block, scale: 0.5 },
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
  for (const other of moved) assert.ok(!sameFit(fit, { ...fit, block: other }), JSON.stringify(other))
  for (const side of ["left", "top", "right", "bottom"] as const) {
    assert.ok(!sameFit(fit, { ...fit, extent: { ...rect, [side]: 0 } }), `extent ${side}`)
    assert.ok(!sameFit(fit, { ...fit, seen: { ...rect, [side]: 0 } }), `seen ${side}`)
  }
})

test("the part of the block on the stage is all of it at rest, and only what the stage shows of a held block wider than the area left beside a sheet", () => {
  const before = fitted(WIDE_STAGE, CONTROLS, null)
  assert.deepEqual(before.seen, before.extent)
  const narrow = { ...WIDE_STAGE, right: WIDE_STAGE.left + 700 }
  const after = fitted(narrow, CONTROLS_ZOOMED, before)
  assert.ok(after.extent.left < 0 && after.extent.right > 700, JSON.stringify(after.extent))
  assert.deepEqual(after.seen, { left: 0, top: after.extent.top, right: 700, bottom: after.extent.bottom })
})

test("when no slide clears an obstacle over the top of the area, the block is fitted again under it", () => {
  const area = { left: 0, top: 0, right: 1100, bottom: 800 }
  assert.deepEqual(fitBlock({ area, ...TALL }, [{ left: 0, top: -50, right: 1100, bottom: 200 }]), fitBlock({ area: { ...area, top: 208 }, ...TALL }, []))
})

test("when no slide clears obstacles over and under the block, it is fitted again between them", () => {
  const area = { left: 0, top: 0, right: 1100, bottom: 800 }
  const over = { left: 600, top: 0, right: 1100, bottom: 100 }
  const under = { left: 0, top: 700, right: 1100, bottom: 800 }
  assert.deepEqual(fitBlock({ area, ...TALL }, [over, under]), fitBlock({ area: { ...area, top: 108, bottom: 692 }, ...TALL }, []))
})

test("an obstacle across the middle of the area counts as under it, the block fitted again above", () => {
  const area = { left: 0, top: 0, right: 1100, bottom: 800 }
  assert.deepEqual(fitBlock({ area, ...TALL }, [{ left: 0, top: 350, right: 1100, bottom: 450 }]), fitBlock({ area: { ...area, bottom: 342 }, ...TALL }, []))
})

const FIT_A: Fit = { block: { scale: 1, figure: { left: 16, top: 226, right: 227, bottom: 369 }, phrase: { left: 16, top: 58, width: 211 }, legend: { left: 247, top: 226 } }, area: { left: 16, top: 16, right: 487, bottom: 628 }, extent: { left: 16, top: 58, right: 487, bottom: 558 }, seen: { left: 16, top: 58, right: 487, bottom: 558 } }
const FIT_B: Fit = { ...FIT_A, block: { ...FIT_A.block, scale: 0.9, phrase: { left: 16, top: 29, width: 263 } } }

test("a fit called for again by the phrase of the fit after it is a flicker: the one made for the taller phrase is kept", () => {
  const a = { fit: FIT_A, phraseHeight: 156 }
  const b = { fit: FIT_B, phraseHeight: 232 }
  const aAgain = { fit: { ...FIT_A }, phraseHeight: 156 }
  assert.equal(settledFit({ older: a, current: b }, aAgain), b)
  const bAgain = { fit: { ...FIT_B }, phraseHeight: 232 }
  assert.equal(settledFit({ older: b, current: a }, bAgain), bAgain)
})

test("in a flicker between fits made for phrases of the same height, the fit shown stays", () => {
  const a = { fit: FIT_A, phraseHeight: 156 }
  const b = { fit: FIT_B, phraseHeight: 156 }
  assert.equal(settledFit({ older: a, current: b }, { fit: FIT_A, phraseHeight: 156 }), b)
})

test("a new fit, the same fit again, a fit after a new frame or a first fit is taken as it comes", () => {
  const a = { fit: FIT_A, phraseHeight: 156 }
  const b = { fit: FIT_B, phraseHeight: 232 }
  const c = { fit: { ...FIT_A, block: { ...FIT_A.block, scale: 0.8 } }, phraseHeight: 300 }
  assert.equal(settledFit({ older: a, current: b }, c), c)
  const bAgain = { fit: FIT_B, phraseHeight: 100 }
  assert.equal(settledFit({ older: a, current: b }, bAgain), bAgain)
  assert.equal(settledFit({ older: null, current: b }, a), a)
  assert.equal(settledFit(null, a), a)
})

function framedHistory() {
  let waiting: (() => void)[] = []
  const history = fitHistory(forget => {
    waiting.push(forget)
  })
  const nextFrame = () => {
    const due = waiting
    waiting = []
    for (const forget of due) forget()
  }
  return { history, nextFrame }
}

test("a block whose phrase and fit call for each other within a frame settles on the fit made for the taller phrase, and stays there", () => {
  const { history } = framedHistory()
  const a = { fit: FIT_A, phraseHeight: 156 }
  const b = { fit: FIT_B, phraseHeight: 232 }
  assert.equal(history.shownFit(), null)
  assert.equal(history.settle(a), a)
  assert.equal(history.shownFit(), FIT_A)
  assert.equal(history.settle(b), b)
  assert.equal(history.shownFit(), FIT_B)
  for (let round = 0; round < 3; round++) {
    assert.equal(history.settle({ fit: { ...FIT_A }, phraseHeight: 156 }), b)
    assert.equal(history.shownFit(), FIT_B)
  }
})

test("a block settled on the newer fit of a flicker keeps it when the older one is called for again", () => {
  const { history } = framedHistory()
  const a = { fit: FIT_A, phraseHeight: 232 }
  const b = { fit: FIT_B, phraseHeight: 156 }
  history.settle(a)
  history.settle(b)
  const aAgain = { fit: { ...FIT_A }, phraseHeight: 232 }
  assert.equal(history.settle(aAgain), aAgain)
  assert.equal(history.settle({ fit: { ...FIT_B }, phraseHeight: 156 }), aAgain)
  assert.equal(history.shownFit(), aAgain.fit)
})

test("a fit gone back to after a frame is taken, the stage or the phrase having truly changed", () => {
  const { history, nextFrame } = framedHistory()
  const a = { fit: FIT_A, phraseHeight: 156 }
  const b = { fit: FIT_B, phraseHeight: 232 }
  history.settle(a)
  history.settle(b)
  nextFrame()
  const aAgain = { fit: { ...FIT_A }, phraseHeight: 156 }
  assert.equal(history.settle(aAgain), aAgain)
  assert.equal(history.shownFit(), aAgain.fit)
})

export const impossibleShown: readonly Shown[] = [
  // @ts-expect-error a fit shown before, with none shown since
  { older: { fit: FIT_A, phraseHeight: 156 }, current: null },
]
