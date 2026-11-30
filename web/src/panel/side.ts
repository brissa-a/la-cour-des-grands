import { BESIDE, LEGEND_WIDTH, MARGIN } from "../layout/block.ts"

export type Side = "open" | "folded" | "yielded"

// From the approved mockup (v16): the votes panel and the deputy sheet are as wide, and a figure narrower than this beside its legend is too small to read.
export const PANEL_WIDTH = 380
const SHEET_WIDTH = 380
const NARROWEST_FIGURE = 320

export function figureRoom(viewport: number): number {
  return viewport - PANEL_WIDTH - SHEET_WIDTH - 2 * MARGIN.x - LEGEND_WIDTH - BESIDE
}

export const CROWDED = `(max-width: ${NARROWEST_FIGURE - figureRoom(0) - 1}px)`

export function toggled(side: Side): Side {
  return side === "open" ? "folded" : "open"
}

export function besideSheet(side: Side, sheetOpen: boolean, crowded: boolean): Side {
  if (sheetOpen && crowded) return side === "open" ? "yielded" : side
  return side === "yielded" ? "open" : side
}

export function unfoldClosesSheet(side: Side): boolean {
  return side === "yielded"
}
