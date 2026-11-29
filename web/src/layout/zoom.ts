import type { Screen } from "../forms/form.ts"
import type { Point } from "../preview/placement.ts"

export type ZoomView = { readonly x: number; readonly y: number; readonly scale: number }

export const WHOLE_VIEW: ZoomView = { x: 0, y: 0, scale: 1 }

// From the approved mockup (v16): the + and − buttons, their keys and a double-click double or halve the scale in a quarter of a second.
export const ZOOM_STEP = Math.log(2)
export const STEP_MS = 250

const MOST = 20
const PHONE_LEAST = 0.5
// The glides end on their scale up to rounding, which must not leave "Vue entière" offered at the whole view.
const SETTLED = 1e-3

export type ScaleRange = { readonly least: number; readonly most: number }

export function scaleRange(screen: Screen): ScaleRange {
  return { least: screen === "desktop" ? 1 : PHONE_LEAST, most: MOST }
}

// On a computer the figure is never smaller than fitted, and at that scale it is the whole view, not a slid one.
function settled(view: ZoomView, screen: Screen): ZoomView {
  return screen === "desktop" && view.scale <= 1 + SETTLED ? WHOLE_VIEW : view
}

export function zoomedAround(view: ZoomView, center: Point, factor: number, screen: Screen): ZoomView {
  const { least, most } = scaleRange(screen)
  const scale = Math.min(most, Math.max(least, view.scale * factor))
  const applied = scale / view.scale
  return settled({ x: center.x - (center.x - view.x) * applied, y: center.y - (center.y - view.y) * applied, scale }, screen)
}

export function slid(view: ZoomView, by: Point, screen: Screen): ZoomView {
  return settled({ x: view.x + by.x, y: view.y + by.y, scale: view.scale }, screen)
}

export function inScreen(view: ZoomView, screen: Screen): ZoomView {
  return zoomedAround(view, { x: 0, y: 0 }, 1, screen)
}

export function zoomedIn(view: ZoomView): boolean {
  return view.scale > 1
}

export type KeyPress = { readonly key: string; readonly ctrlKey: boolean; readonly metaKey: boolean; readonly altKey: boolean; readonly defaultPrevented: boolean }

export type KeyTarget = { readonly tagName: string; readonly isContentEditable: boolean; closest(selectors: string): unknown }

const KEY_STEPS: ReadonlyMap<string, number> = new Map([
  ["+", ZOOM_STEP],
  ["=", ZOOM_STEP],
  ["-", -ZOOM_STEP],
  ["−", -ZOOM_STEP],
  ["_", -ZOOM_STEP],
])
const TYPED_IN = new Set(["INPUT", "TEXTAREA", "SELECT"])

// A key typed in a field, or with a modifier that makes it the browser's own zoom, is left alone, and so is one in an open menu.
export function keyZoom(press: KeyPress, target: KeyTarget | null): number | null {
  const step = KEY_STEPS.get(press.key)
  if (step === undefined || press.defaultPrevented || press.ctrlKey || press.metaKey || press.altKey) return null
  if (target && (TYPED_IN.has(target.tagName) || target.isContentEditable || target.closest('[role="menu"]') !== null)) return null
  return step
}

export function doubleClickZoom({ shiftKey }: { readonly shiftKey: boolean }): number {
  return shiftKey ? -ZOOM_STEP : ZOOM_STEP
}
