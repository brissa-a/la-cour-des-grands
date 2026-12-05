import type { Frame, Screen } from "../forms/form.ts"
import type { Point, Rect } from "../preview/placement.ts"
import type { Fit } from "./block.ts"
import type { FigureArea } from "./freeArea.ts"
import type { DoubleTap } from "./gestures.ts"
import type { Room } from "./inertia.ts"

export type ZoomView = { readonly x: number; readonly y: number; readonly scale: number }

export const WHOLE_VIEW: ZoomView = { x: 0, y: 0, scale: 1 }

// From the approved mockup (v16): the + and − buttons, their keys and a double-click double or halve the scale in a quarter of a second.
export const ZOOM_STEP = Math.log(2)
export const STEP_MS = 250

const MOST = 20
const PHONE_LEAST = 0.5
// The glides end on their scale up to rounding, which must not leave the pill to see the whole figure again offered at the whole view.
const SETTLED = 1e-3
const ORIGIN = { x: 0, y: 0 }

export type ScaleRange = { readonly least: number; readonly most: number }

export function scaleRange(screen: Screen): ScaleRange {
  return { least: screen === "desktop" ? 1 : PHONE_LEAST, most: MOST }
}

// In the svg's units: what zooms with the figure, and the part of it on the stage.
export type ZoomRoom = { readonly all: Rect; readonly seen: Rect; readonly px: number }

export type ZoomBounds = { readonly screen: Screen; readonly room: ZoomRoom | null }

// On a computer the phrase and the legend zoom with the figure: the room is their whole block, mapped from the stage's pixels to the svg's units.
export function zoomRoom({ area, px }: Pick<Frame, "area" | "px">, fit: Pick<Fit, "block" | "extent" | "seen"> | null): ZoomRoom {
  if (!fit) return { all: area, seen: area, px }
  const { figure } = fit.block
  const inSvg = (rect: Rect): Rect => ({
    left: area.left + (rect.left - figure.left) * px,
    top: area.top + (rect.top - figure.top) * px,
    right: area.left + (rect.right - figure.left) * px,
    bottom: area.top + (rect.bottom - figure.top) * px,
  })
  return { all: inSvg(fit.extent), seen: inSvg(fit.seen), px }
}

// As in the mockup, the zoomed block on a computer always covers the part of it on the stage, so a zoom-out wherever it is centred comes home without a jump.
function bounded(view: ZoomView, { screen, room }: ZoomBounds): ZoomView {
  if (screen !== "desktop") return view
  if (view.scale <= 1 + SETTLED) return WHOLE_VIEW
  if (!room) return view
  const { x, y } = spans(view.scale, room)
  return { x: clamp(view.x, x.least, x.most), y: clamp(view.y, y.least, y.most), scale: view.scale }
}

type Span = { readonly least: number; readonly most: number }

function spans(scale: number, { all, seen }: ZoomRoom): { readonly x: Span; readonly y: Span } {
  return {
    x: { least: seen.right - scale * all.right, most: seen.left - scale * all.left },
    y: { least: seen.bottom - scale * all.bottom, most: seen.top - scale * all.top },
  }
}

const NO_ROOM: Room = { below: 0, above: 0 }
const ANY_ROOM: Room = { below: Infinity, above: Infinity }

// How far, in screen pixels, the view can slide each way before its bounds stop it.
export function slideRoom(view: ZoomView, { screen, room }: ZoomBounds, pxPerUnit: number): { readonly x: Room; readonly y: Room } {
  if (screen !== "desktop") return { x: ANY_ROOM, y: ANY_ROOM }
  if (view.scale <= 1 + SETTLED) return { x: NO_ROOM, y: NO_ROOM }
  if (!room) return { x: ANY_ROOM, y: ANY_ROOM }
  const { x, y } = spans(view.scale, room)
  const within = (at: number, { least, most }: Span): Room => ({ below: Math.max(0, (at - least) * pxPerUnit), above: Math.max(0, (most - at) * pxPerUnit) })
  return { x: within(view.x, x), y: within(view.y, y) }
}

// How far the scale can go each way, in natural log.
export function scaleRoom(view: ZoomView, screen: Screen): Room {
  const { least, most } = scaleRange(screen)
  return { below: Math.max(0, Math.log(view.scale / least)), above: Math.max(0, Math.log(most / view.scale)) }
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
  return zoomedAround({ x: carried(view.x, from.all.left, to.all.left), y: carried(view.y, from.all.top, to.all.top), scale: view.scale }, ORIGIN, 1, bounds)
}

// The svg's units on the stage: `scale` pixels to the unit, its origin at `origin` from the stage's top left corner.
export type SvgOnStage = { readonly scale: number; readonly origin: Point }

// The same view in the stage's pixels, for the phrase and the legend laid out over the svg.
export function onStage(view: ZoomView, { scale, origin }: SvgOnStage): ZoomView {
  const rest = 1 - view.scale
  return { x: scale * view.x + rest * origin.x, y: scale * view.y + rest * origin.y, scale: view.scale }
}

export type ScreenMatrix = { readonly a: number; readonly e: number; readonly f: number }

export type CarriedStyle = { readonly transform: string; readonly unzoom: number }

// The phrase and the legend over the svg follow its zoomed view; `unzoom` draws their menus and notes at their own size, the zoom and the block's
// shrinking `textScale` undone, as in the mockup.
export function carriedStyle(view: ZoomView, toScreen: ScreenMatrix, svgAt: Point, textScale: number): CarriedStyle {
  const unzoom = 1 / (view.scale * textScale)
  if (!zoomedIn(view)) return { transform: "", unzoom }
  const { x, y, scale } = onStage(view, { scale: toScreen.a, origin: { x: toScreen.e - svgAt.x, y: toScreen.f - svgAt.y } })
  return { transform: `translate(${x}px, ${y}px) scale(${scale})`, unzoom }
}

// A keyboard reveal moves the zoomed view by as many screen pixels, past the edges of its room.
export function nudged(view: ZoomView, by: Point, pxPerUnit: number): ZoomView {
  if (!zoomedIn(view) || pxPerUnit <= 0) return view
  return { x: view.x + by.x / pxPerUnit, y: view.y + by.y / pxPerUnit, scale: view.scale }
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

// A finger's double tap zooms anywhere, as on Google Maps; a mouse's double-click only off the deputies, unlike Google Maps:
// its first click opens the sheet, which moves the figure from under the pointer, so the second click lands on the sheet or the legend.
export function doubleTapZoom({ pointer, target, shift }: DoubleTap<unknown>): number | null {
  if (pointer === "mouse" && target !== null) return null
  return shift ? -ZOOM_STEP : ZOOM_STEP
}

export function clamp(value: number, least: number, most: number): number {
  return Math.min(most, Math.max(least, value))
}
