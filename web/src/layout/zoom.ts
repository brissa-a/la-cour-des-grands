import type { Frame, Screen } from "../forms/form.ts"
import type { Point } from "../preview/placement.ts"
import type { FigureArea } from "./freeArea.ts"

export type ZoomView = { readonly x: number; readonly y: number; readonly scale: number }

export const WHOLE_VIEW: ZoomView = { x: 0, y: 0, scale: 1 }

// From the approved mockup (v16): the + and − buttons, their keys and a double-click double or halve the scale in a quarter of a second.
export const ZOOM_STEP = Math.log(2)
export const STEP_MS = 250

const MOST = 20
const PHONE_LEAST = 0.5
// The glides end on their scale up to rounding, which must not leave "Vue entière" offered at the whole view.
const SETTLED = 1e-3
const ORIGIN = { x: 0, y: 0 }

export type ScaleRange = { readonly least: number; readonly most: number }

export function scaleRange(screen: Screen): ScaleRange {
  return { least: screen === "desktop" ? 1 : PHONE_LEAST, most: MOST }
}

export type ZoomRoom = Pick<Frame, "area" | "px">

export type ZoomBounds = { readonly screen: Screen; readonly room: ZoomRoom | null }

// As in the mockup, the zoomed figure on a computer always covers its room, so a zoom-out wherever it is centred comes home without a jump.
function bounded(view: ZoomView, { screen, room }: ZoomBounds): ZoomView {
  if (screen !== "desktop") return view
  if (view.scale <= 1 + SETTLED) return WHOLE_VIEW
  if (!room) return view
  const { area } = room
  const rest = 1 - view.scale
  return { x: clamp(view.x, area.right * rest, area.left * rest), y: clamp(view.y, area.bottom * rest, area.top * rest), scale: view.scale }
}

export function zoomedAround(view: ZoomView, center: Point, factor: number, bounds: ZoomBounds): ZoomView {
  const { least, most } = scaleRange(bounds.screen)
  const scale = clamp(view.scale * factor, least, most)
  const applied = scale / view.scale
  return bounded({ x: center.x - (center.x - view.x) * applied, y: center.y - (center.y - view.y) * applied, scale }, bounds)
}

export function slid(view: ZoomView, by: Point, bounds: ZoomBounds): ZoomView {
  return bounded({ x: view.x + by.x, y: view.y + by.y, scale: view.scale }, bounds)
}

// A room moved on a computer carries the zoomed figure with it on the screen, by as many pixels as the room and not that times the scale,
// even when the svg's own scale changed with the stage.
export function followingRoom(view: ZoomView, from: ZoomRoom | null, bounds: ZoomBounds): ZoomView {
  const to = bounds.room
  if (bounds.screen !== "desktop" || !from || !to) return zoomedAround(view, ORIGIN, 1, bounds)
  const rest = 1 - view.scale
  const carried = (offset: number, was: number, is: number) => (offset / from.px + rest * (is / to.px - was / from.px)) * to.px
  return zoomedAround({ x: carried(view.x, from.area.left, to.area.left), y: carried(view.y, from.area.top, to.area.top), scale: view.scale }, ORIGIN, 1, bounds)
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

export function keyZoom(press: KeyPress, target: KeyTarget | null, figure: FigureArea["kind"]): number | null {
  const step = KEY_STEPS.get(press.key)
  if (figure !== "boxed" || step === undefined || press.defaultPrevented || press.ctrlKey || press.metaKey || press.altKey) return null
  if (target && (TYPED_IN.has(target.tagName) || target.isContentEditable || target.closest('[role="menu"]') !== null)) return null
  return step
}

export function doubleClickZoom({ shiftKey }: { readonly shiftKey: boolean }, screen: Screen, onDeputy: boolean): number | null {
  if (screen !== "desktop" || onDeputy) return null
  return shiftKey ? -ZOOM_STEP : ZOOM_STEP
}

export function clamp(value: number, least: number, most: number): number {
  return Math.min(most, Math.max(least, value))
}
