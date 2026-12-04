import type { Rect } from "../preview/placement.ts"
import { freeArea, inStage, type Clearance } from "./freeArea.ts"

// From the approved mockup (v16): the legend column beside the figure, the gap between them and under the phrase, the narrowest figure drawn,
// the steps by which the texts may shrink, and the smallest share of its largest width a figure gives up to keep its texts larger.
export const LEGEND_WIDTH = 240
export const BESIDE = 20
const BELOW_PHRASE = 12
const SMALLEST_FIGURE = 200
const TEXT_SCALES = [1, 0.95, 0.9, 0.85]
const KEEP_TEXTS = 0.75
const SMALLEST_SCALE = 0.25
// Also from the mockup: how far the block keeps from what stays on the screen, and the shares of its slack it tries, from centred to either end.
const PAD = 8
const SLIDES = [0.5, 0.375, 0.625, 0.25, 0.75, 0.125, 0.875, 0, 1]
const CENTRED = { x: 0.5, y: 0.5 }

export const MARGIN: Clearance = { x: 16, y: 16 }

// What ends the legend narrower than its rows, measured from its top to the legend's bottom.
export type LegendFoot = { readonly width: number; readonly height: number }

export type BlockInputs = {
  readonly area: Rect
  readonly ratio: number
  readonly phraseHeight: number
  readonly legendHeight: number
  readonly legendFoot?: LegendFoot
}

export type Measures = Omit<BlockInputs, "area">

// `scale` shrinks the phrase and the legend, texts included; the phrase is laid out `width` wide before it.
export type Block = {
  readonly scale: number
  readonly figure: Rect
  readonly phrase: { readonly left: number; readonly top: number; readonly width: number }
  readonly legend: { readonly left: number; readonly top: number }
}

// `extent` bounds the phrase, the figure and the legend, `seen` the part of it on the stage, both in the stage's own coordinates.
export type Fit = { readonly block: Block; readonly area: Rect; readonly extent: Rect; readonly seen: Rect }

// As in the mockup, a block held while the figure is zoomed keeps its size and its place in the free area, whatever the controls do,
// so that the drawing does not move under the pointer.
export function blockOnStage(stage: Rect, overlays: readonly Rect[], measures: Measures, obstaclesOnScreen: readonly Rect[], held: Fit | null): Fit | null {
  const free = freeArea(stage, overlays, MARGIN)
  if (!free) return null
  const area = inStage(free, stage)
  const onStage = inStage(stage, stage)
  if (held) return keptIn(held, area, onStage)
  const inputs = { area, ...measures }
  const block = fitBlock(inputs, obstaclesOnScreen.map(obstacle => inStage(obstacle, stage)))
  const extent = extentOf(partsOf(block, inputs))
  return { block, area, extent, seen: within(extent, onStage) }
}

export function heldFit(zoomedIn: boolean, held: Fit | null, shown: Fit | null): Fit | null {
  return zoomedIn ? (held ?? shown) : null
}

function keptIn({ block, area: from, extent }: Fit, area: Rect, stage: Rect): Fit {
  const x = kept(extent.left, extent.right, from.left, from.right, area.left, area.right)
  const y = kept(extent.top, extent.bottom, from.top, from.bottom, area.top, area.bottom)
  const moved = { left: extent.left + x, top: extent.top + y, right: extent.right + x, bottom: extent.bottom + y }
  return { block: movedBy(block, x, y), area, extent: moved, seen: within(moved, stage) }
}

function within(rect: Rect, bounds: Rect): Rect {
  return { left: Math.max(rect.left, bounds.left), top: Math.max(rect.top, bounds.top), right: Math.min(rect.right, bounds.right), bottom: Math.min(rect.bottom, bounds.bottom) }
}

function kept(start: number, end: number, fromStart: number, fromEnd: number, toStart: number, toEnd: number): number {
  const size = end - start
  const slack = fromEnd - fromStart - size
  const share = slack === 0 ? 0.5 : (start - fromStart) / slack
  return Math.round(toStart + (toEnd - toStart - size) * share) - start
}

function movedBy({ scale, figure, phrase, legend }: Block, x: number, y: number): Block {
  return {
    scale,
    figure: { left: figure.left + x, top: figure.top + y, right: figure.right + x, bottom: figure.bottom + y },
    phrase: { left: phrase.left + x, top: phrase.top + y, width: phrase.width },
    legend: { left: legend.left + x, top: legend.top + y },
  }
}

function extentOf(parts: readonly Rect[]): Rect {
  return {
    left: Math.min(...parts.map(part => part.left)),
    top: Math.min(...parts.map(part => part.top)),
    right: Math.max(...parts.map(part => part.right)),
    bottom: Math.max(...parts.map(part => part.bottom)),
  }
}

// The phrase, the figure and its legend are one block: the largest figure of the given ratio whose block fits the area, centred in it.
// When the block does not fit at its texts' size, it shrinks whole, as the mockup does on a small screen. A block that would meet
// an obstacle slides in the area, up or down first, then sideways; when no slide clears it, it is fitted again between the obstacles in its way
// over the area's middle and those under it.
export function fitBlock(inputs: BlockInputs, obstacles: readonly Rect[]): Block {
  const { area } = inputs
  const sized = sizeOf(inputs)
  const inTheWay = obstacles.filter(obstacle => meets(area, obstacle))
  const slides = SLIDES.flatMap(x => SLIDES.map(y => placed(sized, area, { x, y })))
  const clear = slides.find(block => !partsOf(block, inputs).some(part => inTheWay.some(obstacle => meets(part, obstacle))))
  if (clear) return clear
  const over = inTheWay.filter(obstacle => obstacle.top + obstacle.bottom < area.top + area.bottom)
  const top = Math.max(area.top, ...over.map(obstacle => obstacle.bottom + PAD))
  const bottom = Math.min(area.bottom, ...inTheWay.filter(obstacle => !over.includes(obstacle)).map(obstacle => obstacle.top - PAD))
  return bottom > top ? fitBlock({ ...inputs, area: { ...area, top, bottom } }, obstacles) : placed(sized, area, CENTRED)
}

type Sized = { readonly scale: number; readonly figureWidth: number; readonly figureHeight: number; readonly above: number; readonly width: number; readonly height: number }

function sizeOf(inputs: BlockInputs): Sized {
  const { ratio, phraseHeight, legendHeight } = inputs
  const scale = scaleOf(inputs)
  const figureWidth = Math.floor(figureWidthAt(scale, inputs))
  const figureHeight = Math.floor(figureWidth / ratio)
  const above = Math.round(scale * (phraseHeight + BELOW_PHRASE))
  return { scale, figureWidth, figureHeight, above, width: figureWidth + scale * (BESIDE + LEGEND_WIDTH), height: above + Math.max(figureHeight, scale * legendHeight) }
}

function placed({ scale, figureWidth, figureHeight, above, width, height }: Sized, area: Rect, slide: { readonly x: number; readonly y: number }): Block {
  const left = Math.round(area.left + (area.right - area.left - width) * slide.x)
  const top = Math.round(area.top + (area.bottom - area.top - height) * slide.y)
  const figureTop = top + above
  return {
    scale,
    figure: { left, top: figureTop, right: left + figureWidth, bottom: figureTop + figureHeight },
    phrase: { left, top, width: figureWidth / scale },
    legend: { left: left + figureWidth + Math.round(scale * BESIDE), top: figureTop },
  }
}

// As in the mockup (v17), a narrow foot may come down beside an obstacle its rows would meet, such as the zoom buttons.
function partsOf({ scale, figure, phrase, legend }: Block, { phraseHeight, legendHeight, legendFoot }: BlockInputs): readonly Rect[] {
  const bottom = legend.top + scale * legendHeight
  const rowsBottom = legendFoot ? bottom - scale * (legendFoot.height + PAD) : bottom
  return [
    { left: phrase.left, top: phrase.top, right: figure.right, bottom: phrase.top + scale * phraseHeight },
    figure,
    { left: legend.left, top: legend.top, right: legend.left + scale * LEGEND_WIDTH, bottom: rowsBottom },
    ...(legendFoot ? [{ left: legend.left, top: rowsBottom, right: legend.left + scale * legendFoot.width, bottom }] : []),
  ]
}

function meets(part: Rect, obstacle: Rect): boolean {
  return part.left < obstacle.right + PAD && obstacle.left - PAD < part.right && part.top < obstacle.bottom + PAD && obstacle.top - PAD < part.bottom
}

function scaleOf(inputs: BlockInputs): number {
  const largest = largestScale(inputs)
  const steps = TEXT_SCALES.filter(scale => scale <= largest)
  const smallestStep = steps.at(-1)
  if (smallestStep !== undefined) {
    const widest = figureWidthAt(smallestStep, inputs)
    return steps.find(scale => figureWidthAt(scale, inputs) >= KEEP_TEXTS * widest) ?? smallestStep
  }
  return largest >= SMALLEST_SCALE ? largest : crampedScale(inputs)
}

// The largest scale at which the figure is still drawn SMALLEST_FIGURE wide beside the legend, under the phrase, and the legend fits the height.
function largestScale({ area, ratio, phraseHeight, legendHeight }: BlockInputs): number {
  const width = area.right - area.left
  const height = area.bottom - area.top
  const above = phraseHeight + BELOW_PHRASE
  return Math.min((width - SMALLEST_FIGURE) / (BESIDE + LEGEND_WIDTH), (height - SMALLEST_FIGURE / ratio) / above, height / (above + legendHeight))
}

// Too small for even that: the block of the narrowest figure shrinks whole, figure included.
function crampedScale({ area, ratio, phraseHeight, legendHeight }: BlockInputs): number {
  const width = area.right - area.left
  const height = area.bottom - area.top
  return Math.min(width / (SMALLEST_FIGURE + BESIDE + LEGEND_WIDTH), height / (phraseHeight + BELOW_PHRASE + Math.max(SMALLEST_FIGURE / ratio, legendHeight)))
}

function figureWidthAt(scale: number, { area, ratio, phraseHeight }: BlockInputs): number {
  const beside = area.right - area.left - scale * (BESIDE + LEGEND_WIDTH)
  const below = area.bottom - area.top - scale * (phraseHeight + BELOW_PHRASE)
  return Math.min(beside, below * ratio)
}

// A fit and the phrase's height it was made for: the phrase is laid out at the width the fit gives it, so its height can call for another fit.
export type Measured = { readonly fit: Fit | null; readonly phraseHeight: number }

// The fit shown and, within the frame, the one shown before it.
export type Shown = { readonly current: Measured; readonly older: Measured | null }

// Two fits may each call for the other, the block flickering between them within a frame until React gives up. Of such a pair the fit made
// for the taller phrase is kept: laid out at its width, the phrase is shorter and only leaves a larger gap over the figure.
export function settledFit(shown: Shown | null, next: Measured): Measured {
  if (!shown?.older || !sameFit(next.fit, shown.older.fit) || sameFit(next.fit, shown.current.fit)) return next
  return shown.current.phraseHeight >= next.phraseHeight ? shown.current : next
}

// Only a return within the frame is a flicker: across frames the stage or the phrase may have truly gone back.
export type FitHistory = { readonly shownFit: () => Fit | null; readonly settle: (next: Measured) => Measured }

export function fitHistory(atNextFrame: (forget: () => void) => void): FitHistory {
  let shown: Shown | null = null
  return {
    shownFit: () => shown?.current.fit ?? null,
    settle(next) {
      const chosen = settledFit(shown, next)
      if (shown === null || !sameFit(chosen.fit, shown.current.fit)) {
        shown = { current: chosen, older: shown?.current ?? null }
        atNextFrame(() => {
          shown = shown && { current: shown.current, older: null }
        })
      }
      return chosen
    },
  }
}

export function sameFit(a: Fit | null, b: Fit | null): boolean {
  if (a === null || b === null) return a === b
  return sameBlock(a.block, b.block) && sameRect(a.extent, b.extent) && sameRect(a.seen, b.seen)
}

function sameBlock(a: Block, b: Block): boolean {
  return (
    a.scale === b.scale &&
    sameRect(a.figure, b.figure) &&
    a.phrase.left === b.phrase.left &&
    a.phrase.top === b.phrase.top &&
    a.phrase.width === b.phrase.width &&
    a.legend.left === b.legend.left &&
    a.legend.top === b.legend.top
  )
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom
}
