import type { Point } from "./placement.ts"

type Move = { readonly t: number; readonly length: number }

export type Trail = { readonly last: Point; readonly since: number; readonly moves: readonly Move[] }

export function extend(trail: Trail | null, at: Point, t: number, windowMs: number): Trail {
  if (trail === null) return { last: at, since: t, moves: [] }
  const move = { t, length: Math.hypot(at.x - trail.last.x, at.y - trail.last.y) }
  return { last: at, since: trail.since, moves: [...trail.moves, move].filter(m => m.t > t - windowMs) }
}

export function calmDelay(moves: readonly Move[], t: number, windowMs: number, limitPx: number): number {
  let travelled = moves.reduce((sum, m) => sum + m.length, 0)
  let calmAt = t
  for (const m of moves) {
    if (travelled <= limitPx) break
    travelled -= m.length
    calmAt = m.t + windowMs
  }
  return calmAt - t
}
