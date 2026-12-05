import type { Point } from "../preview/placement.ts"

// How far a glide may still go each way from where it starts, in the units of its velocity times milliseconds.
export type Room = { readonly below: number; readonly above: number }

export type Coasting = { readonly offset: number; readonly speed: number }

// Friction as on Google Maps: the speed decays exponentially, halving every `halfLifeMs`, so the glide's full course is the speed times its time constant.
export function coasting(velocity: number, elapsedMs: number, halfLifeMs: number): Coasting {
  const constant = halfLifeMs / Math.LN2
  const left = Math.exp(-Math.max(0, elapsedMs) / constant)
  return { offset: velocity * constant * (1 - left), speed: velocity * left }
}

// Slowed so that its full course ends on the bound ahead instead of running into it.
export function withinRoom(velocity: number, halfLifeMs: number, room: Room): number {
  const constant = halfLifeMs / Math.LN2
  return Math.min(room.above / constant, Math.max(-room.below / constant, velocity))
}

// Below these speeds a glide moves less than a third of a pixel, or scales by less than 0.2 %, a frame: it stops.
export const PAN_STOP = 0.02
export const ZOOM_STOP = 0.0001

// `pxPerUnit` screen pixels make one unit of the figure.
export type PanCoast = { readonly velocity: Point; readonly halfLifeMs: number; readonly pxPerUnit: number }
export type ZoomCoast = { readonly rate: number; readonly halfLifeMs: number }

// A glide's move between two instants, in milliseconds since it started, and whether it has stopped by the later one.
export type PanCoasting = { readonly by: Point; readonly done: boolean }
export type ZoomCoasting = { readonly factor: number; readonly done: boolean }

// Null when the figure is not laid out, or when the room left would hold the glide below its stopping speed from the start.
export function panCoast(velocity: Point, room: { readonly x: Room; readonly y: Room }, halfLifeMs: number, pxPerUnit: number): PanCoast | null {
  const kept = { x: withinRoom(velocity.x, halfLifeMs, room.x), y: withinRoom(velocity.y, halfLifeMs, room.y) }
  return pxPerUnit > 0 && Math.hypot(kept.x, kept.y) >= PAN_STOP ? { velocity: kept, halfLifeMs, pxPerUnit } : null
}

export function panCoastBetween({ velocity, halfLifeMs, pxPerUnit }: PanCoast, from: number, to: number): PanCoasting {
  const x = coasting(velocity.x, to, halfLifeMs)
  const y = coasting(velocity.y, to, halfLifeMs)
  const by = { x: (x.offset - coasting(velocity.x, from, halfLifeMs).offset) / pxPerUnit, y: (y.offset - coasting(velocity.y, from, halfLifeMs).offset) / pxPerUnit }
  return { by, done: Math.hypot(x.speed, y.speed) < PAN_STOP }
}

export function zoomCoast(rate: number, room: Room, halfLifeMs: number): ZoomCoast | null {
  const kept = withinRoom(rate, halfLifeMs, room)
  return Math.abs(kept) < ZOOM_STOP ? null : { rate: kept, halfLifeMs }
}

export function zoomCoastBetween({ rate, halfLifeMs }: ZoomCoast, from: number, to: number): ZoomCoasting {
  const { offset, speed } = coasting(rate, to, halfLifeMs)
  return { factor: Math.exp(offset - coasting(rate, from, halfLifeMs).offset), done: Math.abs(speed) < ZOOM_STOP }
}
