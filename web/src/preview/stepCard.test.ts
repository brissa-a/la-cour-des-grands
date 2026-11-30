import assert from "node:assert/strict"
import { test } from "node:test"
import { deputyId, type DeputyId } from "../data/deputyId.ts"
import type { Anchor, Point } from "./placement.ts"
import type { Geometry } from "./previewStore.ts"
import { stepCard } from "./stepCard.ts"

const A = deputyId("PA1")
const B = deputyId("PA2")
const C = deputyId("PA3")
const D = deputyId("PA4")
const LINES = [[A, B], [C, D]]

function figure(at: ReadonlyMap<DeputyId, Point>, reveal: (dot: Anchor) => Point | null) {
  let offset: Point = { x: 0, y: 0 }
  const slides: Point[] = []
  const shown: { id: DeputyId; anchor: Anchor | null }[] = []
  const geometryOf = (id: DeputyId): Geometry | null => {
    const point = at.get(id)
    return point ? { anchor: { x: point.x + offset.x, y: point.y + offset.y, radius: 5 }, dots: () => [], dotRadius: 3, card: "beside" } : null
  }
  const stepper = {
    locate: geometryOf,
    reveal,
    slide: (by: Point) => {
      slides.push(by)
      offset = { x: offset.x + by.x, y: offset.y + by.y }
    },
    show: (id: DeputyId, geometry: Geometry | null) => shown.push({ id, anchor: geometry?.anchor ?? null }),
  }
  return { stepper, slides, shown }
}

const SEATS = new Map([[A, { x: 10, y: 0 }], [B, { x: 20, y: 0 }], [C, { x: 900, y: 0 }], [D, { x: 910, y: 0 }]])

test("a step slides the figure when the next deputy is out of view, and puts the card on that deputy where it lands", () => {
  const { stepper, slides, shown } = figure(SEATS, dot => (dot.x > 500 ? { x: -600, y: 4 } : null))
  stepCard(LINES, B, null, "right", stepper)
  assert.deepEqual(slides, [{ x: -600, y: 4 }])
  assert.deepEqual(shown, [{ id: C, anchor: { x: 300, y: 4, radius: 5 } }])
})

test("a step to a deputy in view leaves the figure still and puts the card on that deputy", () => {
  const { stepper, slides, shown } = figure(SEATS, () => null)
  stepCard(LINES, A, null, "right", stepper)
  assert.deepEqual(slides, [])
  assert.deepEqual(shown, [{ id: B, anchor: { x: 20, y: 0, radius: 5 } }])
})

test("a step passes over the deputy whose sheet is open", () => {
  const { stepper, shown } = figure(SEATS, () => null)
  stepCard(LINES, D, B, "left", stepper)
  stepCard(LINES, A, B, "right", stepper)
  assert.deepEqual(
    shown.map(card => card.id),
    [C, C],
  )
})

test("a step past the figure's last deputy does nothing", () => {
  const { stepper, slides, shown } = figure(SEATS, () => ({ x: 1, y: 1 }))
  stepCard(LINES, D, null, "right", stepper)
  stepCard(LINES, A, null, "left", stepper)
  assert.deepEqual([slides, shown], [[], []])
})

test("a step to a deputy the figure cannot place shows its card unplaced, without sliding", () => {
  const { stepper, slides, shown } = figure(new Map([[A, { x: 10, y: 0 }]]), () => ({ x: 1, y: 1 }))
  stepCard(LINES, A, null, "right", stepper)
  assert.deepEqual([slides, shown], [[], [{ id: B, anchor: null }]])
})
