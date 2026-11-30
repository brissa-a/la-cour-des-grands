import assert from "node:assert/strict"
import { test } from "node:test"
import { deputyId } from "../data/deputyId.ts"
import type { Point } from "../preview/placement.ts"
import { locate, projection } from "./projection.ts"

const A = deputyId("PA1")
const B = deputyId("PA2")

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`)
const nearPoint = (actual: Point, expected: Point) => {
  near(actual.x, expected.x)
  near(actual.y, expected.y)
}

test("a seat lands on the screen through the figure's current transform, zoomed, turned and moved", () => {
  const zoomed = projection({ a: 2, b: 0, c: 0, d: 3, e: 10, f: 20 }, 0.01, "beside", [])
  nearPoint(zoomed.toScreen({ x: 1, y: 0.5 }), { x: 210, y: 170 })
  const turned = projection({ a: 0, b: 2, c: -2, d: 0, e: 5, f: 7 }, 0.01, "beside", [])
  nearPoint(turned.toScreen({ x: 1, y: 0.5 }), { x: -95, y: 207 })
  near(turned.scale, 2)
})

test("a deputy's card is anchored on the ring drawn round its dot, at the zoom of the moment, with every dot on the screen to avoid", () => {
  const seats = [{ point: { x: 0, y: 0 } }, { point: { x: 1, y: 1 } }]
  const geometry = projection({ a: 2, b: 0, c: 0, d: 2, e: 10, f: 20 }, 0.01, "above", seats).geometryAt({ x: 1, y: 1 })
  nearPoint(geometry.anchor, { x: 210, y: 220 })
  near(geometry.anchor.radius, (1.35 + 0.2) * 2 + 2)
  near(geometry.dotRadius, 2)
  assert.equal(geometry.card, "above")
  assert.deepEqual(geometry.dots(), [{ x: 10, y: 20 }, { x: 210, y: 220 }])
})

test("a deputy is located only when seated on a figure that is on the screen", () => {
  const seats = new Map([[A, { point: { x: 1, y: 0 } }]])
  const projected = projection({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, 0.01, "beside", [...seats.values()])
  assert.deepEqual(locate(seats, projected, A)?.anchor.x, 100)
  assert.equal(locate(seats, projected, B), null)
  assert.equal(locate(seats, null, A), null)
})
