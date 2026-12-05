import assert from "node:assert/strict"
import { test } from "node:test"
import { coasting, PAN_STOP, panCoast, panCoastBetween, withinRoom, ZOOM_STOP, zoomCoast, zoomCoastBetween } from "./inertia.ts"

const OPEN = { below: Infinity, above: Infinity }
const CONSTANT = 80 / Math.LN2

const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`)

test("a glide's speed halves every half-life, and its course nears its launch speed times its time constant", () => {
  assert.deepEqual(coasting(2, 0, 80), { offset: 0, speed: 2 })
  const halved = coasting(2, 80, 80)
  close(halved.speed, 1)
  close(halved.offset, CONSTANT)
  const quartered = coasting(-2, 160, 80)
  close(quartered.speed, -0.5)
  close(quartered.offset, -1.5 * CONSTANT)
  close(coasting(2, 1e6, 80).offset, 2 * CONSTANT)
})

test("a glide asked before its start stands at its start", () => {
  assert.deepEqual(coasting(2, -40, 80), { offset: 0, speed: 2 })
})

test("a glide whose course would run past the bound ahead is slowed to end on it, whichever way it goes", () => {
  assert.equal(withinRoom(1, 80, { below: 0, above: CONSTANT }), 1)
  close(withinRoom(1, 80, { below: 1000, above: CONSTANT / 2 }), 0.5)
  assert.equal(withinRoom(-1, 80, { below: CONSTANT, above: 0 }), -1)
  close(withinRoom(-1, 80, { below: CONSTANT / 4, above: 1000 }), -0.25)
  assert.equal(withinRoom(3, 80, OPEN), 3)
  assert.equal(withinRoom(1, 80, { below: 1000, above: 0 }), 0)
})

test("a drag's glide moves the figure, in its units, by its course between two instants on each axis, and stops once slower than its stopping speed", () => {
  const launched = panCoast({ x: 0.6, y: -0.8 }, { x: OPEN, y: OPEN }, 80, 2)
  assert.deepEqual(launched, { velocity: { x: 0.6, y: -0.8 }, halfLifeMs: 80, pxPerUnit: 2 })
  const start = panCoastBetween(launched, 0, 0)
  assert.deepEqual([start.by.x, start.by.y, start.done], [0, 0, false])
  const first = panCoastBetween(launched, 0, 80)
  close(first.by.x, (0.3 * CONSTANT) / 2)
  close(first.by.y, (-0.4 * CONSTANT) / 2)
  const second = panCoastBetween(launched, 80, 160)
  close(second.by.x, (0.15 * CONSTANT) / 2)
  close(second.by.y, (-0.2 * CONSTANT) / 2)
  const stopsAt = 80 * Math.log2(1 / PAN_STOP)
  assert.equal(panCoastBetween(launched, 0, stopsAt - 0.5).done, false)
  assert.equal(panCoastBetween(launched, 0, stopsAt + 0.5).done, true)
  const atStop = panCoast({ x: 0, y: 2 * PAN_STOP }, { x: OPEN, y: OPEN }, 80, 1)
  assert.ok(atStop)
  assert.equal(panCoastBetween(atStop, 0, 80).done, false)
  const kept = panCoast({ x: 1, y: 1 }, { x: { below: 0, above: CONSTANT / 2 }, y: OPEN }, 80, 1)
  assert.ok(kept)
  close(kept.velocity.x, 0.5)
  assert.equal(kept.velocity.y, 1)
})

test("a drag's glide with no room to go, too slow to show, or on a figure not laid out, does not start", () => {
  const none = { below: 0, above: 0 }
  assert.equal(panCoast({ x: 3, y: -3 }, { x: none, y: none }, 80, 1), null)
  assert.equal(panCoast({ x: PAN_STOP * 0.6, y: PAN_STOP * 0.79 }, { x: OPEN, y: OPEN }, 80, 1), null)
  assert.notEqual(panCoast({ x: PAN_STOP * 0.6, y: PAN_STOP * 0.81 }, { x: OPEN, y: OPEN }, 80, 1), null)
  assert.notEqual(panCoast({ x: PAN_STOP, y: 0 }, { x: OPEN, y: OPEN }, 80, 1), null)
  assert.equal(panCoast({ x: 3, y: -3 }, { x: OPEN, y: OPEN }, 80, 0), null)
})

test("a pinch's glide scales by its course between two instants in the scale left, and stops once slower than its stopping rate", () => {
  const launched = zoomCoast(-0.002, { below: 10, above: 0 }, 40)
  assert.deepEqual(launched, { rate: -0.002, halfLifeMs: 40 })
  close(zoomCoastBetween(launched, 0, 40).factor, Math.exp((-0.001 * 40) / Math.LN2))
  close(zoomCoastBetween(launched, 40, 80).factor, Math.exp((-0.0005 * 40) / Math.LN2))
  const stopsAt = 40 * Math.log2(0.002 / ZOOM_STOP)
  assert.equal(zoomCoastBetween(launched, 0, stopsAt - 0.5).done, false)
  assert.equal(zoomCoastBetween(launched, 0, stopsAt + 0.5).done, true)
  const atStop = zoomCoast(2 * ZOOM_STOP, OPEN, 40)
  assert.ok(atStop)
  assert.equal(zoomCoastBetween(atStop, 0, 40).done, false)
  const kept = zoomCoast(0.002, { below: 0, above: 0.01 }, 40)
  assert.ok(kept)
  close(kept.rate, (0.01 * Math.LN2) / 40)
})

test("a pinch's glide at the end of the scale, or too slow to show, does not start", () => {
  assert.equal(zoomCoast(0.002, { below: 10, above: 0 }, 40), null)
  assert.equal(zoomCoast(-ZOOM_STOP * 0.99, OPEN, 40), null)
  assert.notEqual(zoomCoast(-ZOOM_STOP, OPEN, 40), null)
})
