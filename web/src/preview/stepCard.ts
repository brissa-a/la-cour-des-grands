import type { DeputyId } from "../data/deputyId.ts"
import { stepAcross, type Direction } from "./neighbours.ts"
import type { Anchor, Point } from "./placement.ts"
import type { Geometry } from "./previewStore.ts"

export type CardStepper = {
  readonly locate: (id: DeputyId) => Geometry | null
  readonly reveal: (dot: Anchor) => Point | null
  readonly slide: (by: Point) => void
  readonly show: (id: DeputyId, geometry: Geometry | null) => void
}

export function stepCard(
  lines: readonly (readonly DeputyId[])[],
  from: DeputyId,
  selected: DeputyId | null,
  direction: Direction,
  { locate, reveal, slide, show }: CardStepper,
): void {
  const next = stepAcross(lines, from, direction, selected)
  if (next === null) return
  const before = locate(next)
  const shift = before && reveal(before.anchor)
  if (shift) slide(shift)
  show(next, locate(next))
}
