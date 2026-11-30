import type { DeputyId } from "../data/deputyId.ts"
import type { CardPolicy } from "../forms/form.ts"
import type { Point } from "../preview/placement.ts"
import type { Geometry } from "../preview/previewStore.ts"

// Chrome skips repainting SVG elements whose CSS transform transitions use coordinates around ±1.
export const DOT_SCALE = 100
export const RING_STROKE = 0.4
const RING_PX = 2
export const FOCUS_SCALE = 1.35

export type ScreenMatrix = Pick<DOMMatrixReadOnly, "a" | "b" | "c" | "d" | "e" | "f">

export type Seat = { readonly point: Point }

export type Projection = {
  readonly scale: number
  readonly toScreen: (point: Point) => Point
  readonly geometryAt: (point: Point) => Geometry
}

export function projection(ctm: ScreenMatrix, radius: number, card: CardPolicy, seats: readonly Seat[]): Projection {
  const scale = Math.hypot(ctm.a, ctm.b)
  const toScreen = ({ x, y }: Point): Point => {
    const lx = x * DOT_SCALE
    const ly = y * DOT_SCALE
    return { x: ctm.a * lx + ctm.c * ly + ctm.e, y: ctm.b * lx + ctm.d * ly + ctm.f }
  }
  const geometryAt = (point: Point): Geometry => ({
    anchor: { ...toScreen(point), radius: (radius * DOT_SCALE * FOCUS_SCALE + RING_STROKE / 2) * scale + RING_PX },
    dots: () => seats.map(seat => toScreen(seat.point)),
    dotRadius: radius * DOT_SCALE * scale,
    card,
  })
  return { scale, toScreen, geometryAt }
}

export function locate(seats: ReadonlyMap<DeputyId, Seat>, projected: Projection | null, id: DeputyId): Geometry | null {
  const seat = seats.get(id)
  return seat && projected ? projected.geometryAt(seat.point) : null
}
