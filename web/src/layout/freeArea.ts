import type { Rect } from "../preview/placement.ts"

export type Clearance = { readonly x: number; readonly y: number }

// `boxed`: the figure is drawn in a box of the stage laid out beside its legend, unknown until that block is fitted.
export type FigureArea = { readonly kind: "free"; readonly clearance: Clearance } | { readonly kind: "boxed"; readonly box: Rect | null }

export type FigureRoom = { readonly kind: "unmeasured" } | { readonly kind: "cramped" } | { readonly kind: "area"; readonly area: Rect }

export function figureRoom(figure: FigureArea, stage: Rect, overlays: readonly Rect[]): FigureRoom {
  const area = figure.kind === "free" ? freeArea(stage, overlays, figure.clearance) : figure.box && onScreen(figure.box, stage)
  if (area !== null) return { kind: "area", area }
  return figure.kind === "boxed" ? { kind: "unmeasured" } : { kind: "cramped" }
}

export function inStage(rect: Rect, stage: Rect): Rect {
  return { left: rect.left - stage.left, top: rect.top - stage.top, right: rect.right - stage.left, bottom: rect.bottom - stage.top }
}

export function onScreen(rect: Rect, stage: Rect): Rect {
  return { left: stage.left + rect.left, top: stage.top + rect.top, right: stage.left + rect.right, bottom: stage.top + rect.bottom }
}

export function freeArea(stage: Rect, overlays: readonly Rect[], clearance: Clearance): Rect | null {
  let top = stage.top
  let bottom = stage.bottom
  for (const overlay of overlays) {
    if (overlay.right <= stage.left || overlay.left >= stage.right) continue
    if (overlay.top + overlay.bottom < stage.top + stage.bottom) top = Math.max(top, overlay.bottom)
    else bottom = Math.min(bottom, overlay.top)
  }
  return inset({ left: stage.left, top, right: stage.right, bottom }, clearance) ?? inset(stage, clearance)
}

export function bleedBelow(area: Rect, covers: readonly Rect[]): number {
  let bottom = area.bottom
  for (const cover of covers) if (cover.right > area.left && cover.left < area.right && cover.top >= area.bottom) bottom = Math.max(bottom, cover.bottom)
  return bottom - area.bottom
}

function inset(rect: Rect, { x, y }: Clearance): Rect | null {
  const inner = { left: rect.left + x, top: rect.top + y, right: rect.right - x, bottom: rect.bottom - y }
  return inner.right > inner.left && inner.bottom > inner.top ? inner : null
}
