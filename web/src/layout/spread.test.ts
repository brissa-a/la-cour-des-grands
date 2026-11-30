import assert from "node:assert/strict"
import { test } from "node:test"
import type { Point } from "../sources/shapes.ts"
import { spreadPoints } from "./spread.ts"

const between = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

const closestPair = (points: readonly Point[]) => Math.min(...points.flatMap((a, i) => points.slice(i + 1).map(b => between(a, b))))

function pair(points: readonly Point[]): readonly [Point, Point] {
  const [a, b] = points
  if (a === undefined || b === undefined) throw new Error("Not two points")
  return [a, b]
}

test("points already the separation apart stay where they are, settled", () => {
  const homes = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 9 }]
  assert.deepEqual(spreadPoints(homes, 10), { points: homes, settled: true })
})

test("two points too close end the separation apart, either side of their middle, along the line joining them", () => {
  const { points, settled } = spreadPoints([{ x: 2, y: 1 }, { x: 5, y: 5 }], 10)
  const [a, b] = pair(points)
  assert.equal(settled, true)
  assert.ok(Math.abs(between(a, b) - 10) < 1e-9, `${between(a, b)}`)
  assert.ok(Math.abs((a.x + b.x) / 2 - 3.5) < 1e-9 && Math.abs((a.y + b.y) / 2 - 3) < 1e-9)
  assert.ok(Math.abs((b.y - a.y) / (b.x - a.x) - 4 / 3) < 1e-9)
})

test("a pair too close is found whichever side of the other the first one lies, across the cells of the search", () => {
  const offsets = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => ({ dx, dy }))).filter(({ dx, dy }) => dx !== 0 || dy !== 0)
  for (const { dx, dy } of offsets) {
    const first = { x: 5 + 4.5 * dx, y: 5 + 4.5 * dy }
    const [a, b] = pair(spreadPoints([first, { x: first.x + dx, y: first.y + dy }], 10).points)
    assert.ok(between(a, b) > 10 - 1e-9, `${dx} ${dy}: ${between(a, b)}`)
  }
})

test("points on the same spot part along the horizontal", () => {
  const { points, settled } = spreadPoints([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }], 10)
  assert.equal(settled, true)
  assert.ok(closestPair(points) > 10 * 0.99, `${closestPair(points)}`)
  assert.deepEqual(points.map(p => p.y), [0, 0, 0])
})

test("a crowd spreads around where it stands until no two points are within 99 % of the separation", () => {
  const homes = [-1, 0, 1].flatMap(x => [-1, 0, 1].map(y => ({ x, y })))
  const { points, settled } = spreadPoints(homes, 4)
  assert.equal(settled, true)
  assert.ok(closestPair(points) > 4 * 0.99, `${closestPair(points)}`)
  const mean = points.reduce((sum, p) => ({ x: sum.x + p.x / 9, y: sum.y + p.y / 9 }), { x: 0, y: 0 })
  assert.ok(Math.hypot(mean.x, mean.y) < 1e-9, `${mean.x} ${mean.y}`)
  const widest = Math.max(...points.map(p => Math.hypot(p.x, p.y)))
  assert.ok(widest < 2 * 4, `${widest}`)
})

test("a crowd not cleared within the rounds allowed comes back unsettled", () => {
  const homes = [-1, 0, 1].flatMap(x => [-1, 0, 1].map(y => ({ x, y })))
  const needed = Array.from({ length: 50 }, (_, rounds) => rounds).find(rounds => spreadPoints(homes, 4, rounds).settled)
  assert.ok(needed !== undefined && needed > 1, String(needed))
  assert.equal(spreadPoints(homes, 4, needed - 1).settled, false)
  assert.notDeepEqual(spreadPoints(homes, 4, needed - 1).points, spreadPoints(homes, 4, needed).points)
  assert.deepEqual(spreadPoints(homes, 4, 0), { points: homes, settled: false })
})

test("a pair at 99 % of the separation is pushed to it but already counts as settled", () => {
  const { points, settled } = spreadPoints([{ x: 0, y: 0 }, { x: 4 * 0.99, y: 0 }], 4, 1)
  assert.equal(settled, true)
  assert.ok(Math.abs(closestPair(points) - 4) < 1e-9)
})

test("a point far from a crowd is not moved by it", () => {
  const { points } = spreadPoints([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 100, y: 100 }], 10)
  assert.deepEqual(points[2], { x: 100, y: 100 })
})

test("each point spread keeps what it carries beside its place, in the order given", () => {
  const { points } = spreadPoints([{ x: 0, y: 0, code: "a" }, { x: 0, y: 0, code: "b" }, { x: 50, y: 0, code: "c" }], 10)
  assert.deepEqual(points.map(point => point.code), ["a", "b", "c"])
  assert.deepEqual(points.map(point => point.x), [-5, 5, 50])
})
