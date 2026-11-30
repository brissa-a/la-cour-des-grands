import type { Rect } from "../preview/placement.ts"

const MARGIN = 8

// The `--unzoom` set over the texts, the parent's pixels in a screen pixel; an offsetWidth, rounded, would be off by pixels once zoomed far.
export function unzoomOf(property: string): number {
  const unzoom = Number.parseFloat(property)
  return Number.isFinite(unzoom) && unzoom > 0 ? unzoom : 1
}

// The `translate` keeping an open menu or note inside the stage, set in the pixels of its parent, which the zoom and the block's shrinking scale.
export function popupTranslate(popup: Rect, stage: Rect, unzoom: number): string {
  const x = shiftInto(popup.left, popup.right, stage.left, stage.right)
  const y = shiftInto(popup.top, popup.bottom, stage.top, stage.bottom)
  if (x === 0 && y === 0) return ""
  return `${x * unzoom}px ${y * unzoom}px`
}

// One larger than the stage keeps its start in, so that a menu's title stays readable.
function shiftInto(start: number, end: number, stageStart: number, stageEnd: number): number {
  return Math.max(stageStart + MARGIN - start, Math.min(0, stageEnd - MARGIN - end))
}
