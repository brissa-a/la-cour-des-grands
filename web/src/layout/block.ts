import type { Rect } from "../preview/placement.ts"
import { freeArea, inStage, type Clearance } from "./freeArea.ts"

// From the approved mockup (v16): the legend column beside the figure, the gap between them and under the phrase, the narrowest figure drawn,
// the steps by which the texts may shrink, and the smallest share of its largest width a figure gives up to keep its texts larger.
export const LEGEND_WIDTH = 240
const BESIDE = 20
const BELOW_PHRASE = 12
const SMALLEST_FIGURE = 200
const TEXT_SCALES = [1, 0.95, 0.9, 0.85]
const KEEP_TEXTS = 0.75
const SMALLEST_SCALE = 0.25

const MARGIN: Clearance = { x: 16, y: 16 }

export type BlockInputs = {
  readonly area: Rect
  readonly ratio: number
  readonly phraseHeight: number
  readonly legendHeight: number
}

export type Measures = Omit<BlockInputs, "area">

// `scale` shrinks the phrase and the legend, texts included; the phrase is laid out `width` wide before it.
export type Block = {
  readonly scale: number
  readonly figure: Rect
  readonly phrase: { readonly left: number; readonly top: number; readonly width: number }
  readonly legend: { readonly left: number; readonly top: number }
}

export function blockOnStage(stage: Rect, overlays: readonly Rect[], measures: Measures): Block | null {
  const area = freeArea(stage, overlays, MARGIN)
  return area && fitBlock({ area: inStage(area, stage), ...measures })
}

// The phrase, the figure and its legend are one block: the largest figure of the given ratio whose block fits the area, centred in it.
// When the block does not fit at its texts' size, it shrinks whole, as the mockup does on a small screen.
export function fitBlock(inputs: BlockInputs): Block {
  const { area, ratio, phraseHeight, legendHeight } = inputs
  const scale = scaleOf(inputs)
  const figureWidth = Math.floor(figureWidthAt(scale, inputs))
  const figureHeight = Math.floor(figureWidth / ratio)
  const above = Math.round(scale * (phraseHeight + BELOW_PHRASE))
  const blockWidth = figureWidth + scale * (BESIDE + LEGEND_WIDTH)
  const blockHeight = above + Math.max(figureHeight, scale * legendHeight)
  const left = Math.round(area.left + (area.right - area.left - blockWidth) / 2)
  const top = Math.round(area.top + (area.bottom - area.top - blockHeight) / 2)
  const figureTop = top + above
  return {
    scale,
    figure: { left, top: figureTop, right: left + figureWidth, bottom: figureTop + figureHeight },
    phrase: { left, top, width: figureWidth / scale },
    legend: { left: left + figureWidth + Math.round(scale * BESIDE), top: figureTop },
  }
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

export function sameBlock(a: Block | null, b: Block | null): boolean {
  if (a === null || b === null) return a === b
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
