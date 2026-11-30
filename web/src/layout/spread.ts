import type { Point } from "../sources/shapes.ts"

const MAX_ROUNDS = 400
const SETTLED = 0.99

type Moving = { x: number; y: number }

export type Spread = { readonly points: readonly Point[]; readonly settled: boolean }

function pushApart(a: Moving, b: Moving, separation: number): boolean {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const distance = Math.hypot(dx, dy)
  const [ux, uy] = distance === 0 ? [1, 0] : [dx / distance, dy / distance]
  const half = Math.max(0, (separation - distance) / 2)
  a.x -= ux * half
  a.y -= uy * half
  b.x += ux * half
  b.y += uy * half
  return distance < separation * SETTLED
}

// Pushes apart, round after round, the points closer than the separation, each pair by halves along the line joining them, until none is within 99 % of it.
export function spreadPoints(homes: readonly Point[], separation: number, rounds = MAX_ROUNDS): Spread {
  const moving = homes.map(({ x, y }): Moving => ({ x, y }))
  const cellOf = (p: Moving) => [Math.floor(p.x / separation), Math.floor(p.y / separation)] as const
  for (let round = 0; round < rounds; round++) {
    const grid = Map.groupBy(moving.entries(), ([, p]) => cellOf(p).join(" "))
    let crowded = false
    for (const [i, a] of moving.entries()) {
      const [x, y] = cellOf(a)
      for (const nearX of [x - 1, x, x + 1]) {
        for (const nearY of [y - 1, y, y + 1]) {
          const near = grid.get(`${nearX} ${nearY}`)
          if (near === undefined) continue
          for (const [j, b] of near) {
            if (j > i && pushApart(a, b, separation)) crowded = true
          }
        }
      }
    }
    if (!crowded) return { points: moving, settled: true }
  }
  return { points: moving, settled: false }
}
