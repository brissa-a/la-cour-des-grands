import type { Rect } from "../preview/placement.ts"

// From the approved mockup (v16): the legend column beside the figure, the gap between them and under the phrase, and the narrowest figure drawn.
export const LEGEND_WIDTH = 240
const BESIDE = 20
const BELOW_PHRASE = 12
const SMALLEST_FIGURE = 200

export type BlockInputs = {
  readonly area: Rect
  readonly ratio: number
  readonly phraseHeight: number
  readonly legendHeight: number
}

export type Block = {
  readonly figure: Rect
  readonly phrase: { readonly left: number; readonly top: number; readonly width: number }
  readonly legend: { readonly left: number; readonly top: number }
}

// The phrase, the figure and its legend are one block: the largest figure of the given ratio whose block fits the area, centred in it.
export function fitBlock({ area, ratio, phraseHeight, legendHeight }: BlockInputs): Block {
  const width = area.right - area.left
  const height = area.bottom - area.top
  const above = phraseHeight + BELOW_PHRASE
  const figureWidth = Math.floor(Math.max(SMALLEST_FIGURE, Math.min(width - BESIDE - LEGEND_WIDTH, (height - above) * ratio)))
  const figureHeight = Math.floor(figureWidth / ratio)
  const blockHeight = above + Math.max(figureHeight, legendHeight)
  const left = Math.round(area.left + Math.max(0, (width - figureWidth - BESIDE - LEGEND_WIDTH) / 2))
  const top = Math.round(area.top + Math.max(0, (height - blockHeight) / 2))
  const figureTop = top + above
  return {
    figure: { left, top: figureTop, right: left + figureWidth, bottom: figureTop + figureHeight },
    phrase: { left, top, width: figureWidth },
    legend: { left: left + figureWidth + BESIDE, top: figureTop },
  }
}

export function sameBlock(a: Block | null, b: Block | null): boolean {
  if (a === null || b === null) return a === b
  return (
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
