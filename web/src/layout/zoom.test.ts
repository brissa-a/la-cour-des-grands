import assert from "node:assert/strict"
import { test } from "node:test"
import { carriedStyle, doubleTapZoom, followingRoom, keyZoom, nudged, onStage, scaleRange, scaleRoom, slid, slideRoom, WHOLE_VIEW, ZOOM_STEP, zoomedAround, zoomedIn, zoomRoom, type KeyPress, type KeyTarget, type ZoomBounds } from "./zoom.ts"
import type { DoubleTap, PointerKind } from "./gestures.ts"

const CENTER = { x: 300, y: 200 }
const DESKTOP: ZoomBounds = { screen: "desktop", room: null }
const PHONE: ZoomBounds = { screen: "phone", room: null }
const ROOM = { left: 20, top: 10, right: 820, bottom: 530 }
const ROOMED: ZoomBounds = { screen: "desktop", room: { all: ROOM, seen: ROOM, px: 1 } }

const doubleTap = (pointer: PointerKind, target: string | null, shift = false): DoubleTap<string | null> => ({ kind: "doubleTap", at: CENTER, pointer, target, shift })

test("a step doubles or halves the scale, and a double-click off the deputies zooms in, out with Shift", () => {
  assert.equal(Math.exp(ZOOM_STEP), 2)
  assert.equal(doubleTapZoom(doubleTap("mouse", null)), ZOOM_STEP)
  assert.equal(doubleTapZoom(doubleTap("mouse", null, true)), -ZOOM_STEP)
})

test("a double-click on a deputy does not zoom", () => {
  assert.equal(doubleTapZoom(doubleTap("mouse", "PA1")), null)
  assert.equal(doubleTapZoom(doubleTap("mouse", "PA1", true)), null)
})

test("a finger's double tap zooms in anywhere, on a deputy too, out with Shift", () => {
  for (const pointer of ["touch", "pen"] as const) {
    assert.equal(doubleTapZoom(doubleTap(pointer, "PA1")), ZOOM_STEP)
    assert.equal(doubleTapZoom(doubleTap(pointer, null)), ZOOM_STEP)
    assert.equal(doubleTapZoom(doubleTap(pointer, "PA1", true)), -ZOOM_STEP)
  }
})

test("zooming keeps the point under the pointer in place", () => {
  const view = zoomedAround({ x: -40, y: 10, scale: 1.5 }, CENTER, 2, DESKTOP)
  assert.equal(view.scale, 3)
  assert.equal((CENTER.x - view.x) / view.scale, (CENTER.x + 40) / 1.5)
  assert.equal((CENTER.y - view.y) / view.scale, (CENTER.y - 10) / 1.5)
})

test("on a computer the figure is never drawn smaller than fitted, and zooming back out to it shows it whole, unslid", () => {
  assert.equal(scaleRange("desktop").least, 1)
  assert.equal(zoomedAround({ x: -300, y: -200, scale: 2 }, CENTER, 0.25, DESKTOP), WHOLE_VIEW)
  assert.equal(zoomedAround(WHOLE_VIEW, CENTER, 0.5, DESKTOP), WHOLE_VIEW)
})

test("a glide ending on the fitted scale up to rounding shows the whole view, a hair above it does not", () => {
  assert.equal(zoomedAround({ x: -3, y: -2, scale: 2 }, CENTER, 1.0005 / 2, DESKTOP), WHOLE_VIEW)
  assert.notEqual(zoomedAround({ x: -3, y: -2, scale: 2 }, CENTER, 1.002 / 2, DESKTOP), WHOLE_VIEW)
  assert.equal(slid({ x: -3, y: -2, scale: 1 + 1e-3 }, { x: 0, y: 0 }, DESKTOP), WHOLE_VIEW)
})

test("on a computer the zoomed figure cannot be slid off its room: its edges stop on the room's", () => {
  const view = { x: -1500, y: -1000, scale: 4 }
  assert.deepEqual(slid(view, { x: 0, y: 0 }, ROOMED), view)
  assert.deepEqual(slid(view, { x: 3000, y: 3000 }, ROOMED), { x: -60, y: -30, scale: 4 })
  assert.deepEqual(slid(view, { x: -3000, y: -3000 }, ROOMED), { x: -2460, y: -1590, scale: 4 })
})

test("zooming out around another point than the one zoomed into brings the figure back to its room without a jump", () => {
  const zoomedNearTheRightEdge = zoomedAround(WHOLE_VIEW, { x: 780, y: 270 }, 2, ROOMED)
  const middle = { x: (ROOM.left + ROOM.right) / 2, y: (ROOM.top + ROOM.bottom) / 2 }
  let view = zoomedNearTheRightEdge
  for (const scale of [1.5, 1.1, 1.01, 1.002]) {
    view = zoomedAround(view, middle, scale / view.scale, ROOMED)
    const near = 1e-9
    assert.ok(view.x <= ROOM.left * (1 - scale) + near && view.x >= ROOM.right * (1 - scale) - near, `x at ${scale}`)
    assert.ok(view.y <= ROOM.top * (1 - scale) + near && view.y >= ROOM.bottom * (1 - scale) - near, `y at ${scale}`)
  }
  assert.ok(Math.abs(view.x) < 2 && Math.abs(view.y) < 2, JSON.stringify(view))
  assert.equal(zoomedAround(view, middle, 1 / view.scale, ROOMED), WHOLE_VIEW)
})

test("a zoomed block cut by the stage's edge slides until either end of it, not only its part on the stage, reaches that part's edge", () => {
  const seen = { ...ROOM, right: 620 }
  const cut: ZoomBounds = { screen: "desktop", room: { all: ROOM, seen, px: 1 } }
  const view = { x: -500, y: -300, scale: 2 }
  assert.deepEqual(slid(view, { x: 3000, y: 3000 }, cut), { x: seen.left - 2 * ROOM.left, y: seen.top - 2 * ROOM.top, scale: 2 })
  assert.deepEqual(slid(view, { x: -3000, y: -3000 }, cut), { x: seen.right - 2 * ROOM.right, y: seen.bottom - 2 * ROOM.bottom, scale: 2 })
})

test("on a computer the room is the phrase, figure and legend's block, mapped from the stage's pixels to the svg's units through the figure", () => {
  const frame = { area: { left: 100, top: 50, right: 900, bottom: 450 }, px: 0.5 }
  const figure = { left: 300, top: 200, right: 1900, bottom: 1000 }
  const block = { scale: 1, figure, phrase: { left: 300, top: 120, width: 1600 }, legend: { left: 1920, top: 200 } }
  const fit = { block, extent: { left: 300, top: 120, right: 2160, bottom: 1010 }, seen: { left: 360, top: 120, right: 2000, bottom: 1010 } }
  assert.deepEqual(zoomRoom(frame, fit), {
    all: { left: 100, top: 10, right: 1030, bottom: 455 },
    seen: { left: 130, top: 10, right: 950, bottom: 455 },
    px: 0.5,
  })
  assert.deepEqual(zoomRoom(frame, null), { all: frame.area, seen: frame.area, px: 0.5 })
})

test("the phrase and the legend over the svg are zoomed onto the very pixels the svg's own view puts their points on", () => {
  const svg = { scale: 1.25, origin: { x: 40, y: -12 } }
  const view = { x: -300, y: -140, scale: 3 }
  const carried = onStage(view, svg)
  assert.equal(carried.scale, 3)
  for (const p of [{ x: 0, y: 0 }, { x: 120, y: 80 }, { x: -50, y: 900 }]) {
    const stage = { x: svg.origin.x + svg.scale * p.x, y: svg.origin.y + svg.scale * p.y }
    const zoomedSvg = { x: svg.origin.x + svg.scale * (view.x + view.scale * p.x), y: svg.origin.y + svg.scale * (view.y + view.scale * p.y) }
    assert.ok(Math.abs(carried.x + carried.scale * stage.x - zoomedSvg.x) < 1e-9 && Math.abs(carried.y + carried.scale * stage.y - zoomedSvg.y) < 1e-9, JSON.stringify(p))
  }
  assert.deepEqual(onStage(WHOLE_VIEW, svg), WHOLE_VIEW)
})

test("a zoomed figure follows its room on the screen, by as many pixels as the room moved, though the svg's own scale changed", () => {
  const from = { all: ROOM, seen: ROOM, px: 0.8 }
  const moved = { left: -280, top: 100, right: 920, bottom: 880 }
  const to = { all: moved, seen: moved, px: 1.2 }
  const view = { x: -400, y: -300, scale: 3 }
  const followed = followingRoom(view, from, { screen: "desktop", room: to })
  const onScreen = (v: typeof view, px: number, p: { x: number; y: number }) => ({ x: (v.x + v.scale * p.x) / px, y: (v.y + v.scale * p.y) / px })
  const dot = { x: 500, y: 300 }
  const relaid = { x: moved.left + (dot.x - ROOM.left) * 1.5, y: moved.top + (dot.y - ROOM.top) * 1.5 }
  const roomMoved = { x: moved.left / to.px - ROOM.left / from.px, y: moved.top / to.px - ROOM.top / from.px }
  const was = onScreen(view, from.px, dot)
  const is = onScreen(followed, to.px, relaid)
  assert.ok(Math.abs(is.x - (was.x + roomMoved.x)) < 1e-9 && Math.abs(is.y - (was.y + roomMoved.y)) < 1e-9, JSON.stringify({ was, is, roomMoved }))
  assert.deepEqual(followingRoom(view, from, { screen: "desktop", room: from }), view)
  assert.deepEqual(followingRoom(view, null, ROOMED), view)
})

test("a phone still shrinks the figure to half and keeps it where it was slid, its room not followed", () => {
  const phoneRoomed: ZoomBounds = { screen: "phone", room: { all: ROOM, seen: ROOM, px: 1 } }
  assert.equal(scaleRange("phone").least, 0.5)
  assert.deepEqual(zoomedAround({ x: 0, y: 0, scale: 1 }, CENTER, 0.25, phoneRoomed), { x: 150, y: 100, scale: 0.5 })
  assert.deepEqual(slid({ x: 0, y: 0, scale: 2 }, { x: 5, y: -7 }, phoneRoomed), { x: 5, y: -7, scale: 2 })
  assert.deepEqual(followingRoom({ x: -40, y: -20, scale: 2 }, { all: { ...ROOM, left: 0 }, seen: ROOM, px: 2 }, phoneRoomed), { x: -40, y: -20, scale: 2 })
})

test("the scale stops at 20 on either screen", () => {
  assert.equal(zoomedAround({ x: 0, y: 0, scale: 16 }, CENTER, 2, DESKTOP).scale, 20)
  assert.equal(zoomedAround({ x: 0, y: 0, scale: 16 }, CENTER, 2, PHONE).scale, 20)
  assert.equal(scaleRange("desktop").most, 20)
})

test("on a computer the whole view does not slide, a zoomed one does", () => {
  assert.equal(slid(WHOLE_VIEW, { x: 20, y: 10 }, DESKTOP), WHOLE_VIEW)
  assert.deepEqual(slid({ x: -100, y: -50, scale: 2 }, { x: 20, y: 10 }, DESKTOP), { x: -80, y: -40, scale: 2 })
})

test("a view brought to a computer from a phone is never smaller than the whole view, and a zoomed one is kept", () => {
  assert.equal(followingRoom({ x: 40, y: 20, scale: 0.6 }, null, DESKTOP), WHOLE_VIEW)
  assert.deepEqual(followingRoom({ x: -40, y: -20, scale: 2 }, null, DESKTOP), { x: -40, y: -20, scale: 2 })
  assert.deepEqual(followingRoom({ x: 40, y: 20, scale: 0.6 }, null, PHONE), { x: 40, y: 20, scale: 0.6 })
})

test("only a view larger than the fitted figure is zoomed in", () => {
  assert.ok(!zoomedIn(WHOLE_VIEW))
  assert.ok(!zoomedIn({ x: 10, y: 0, scale: 0.8 }))
  assert.ok(zoomedIn({ x: 0, y: 0, scale: 1.01 }))
})

const press = (key: string, more: Partial<KeyPress> = {}): KeyPress => ({ key, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, ...more })
const element = (tagName: string, more: Partial<{ isContentEditable: boolean; inMenu: boolean }> = {}): KeyTarget => ({
  tagName,
  isContentEditable: more.isContentEditable ?? false,
  closest: selectors => (more.inMenu && selectors === '[role="menu"]' ? {} : null),
})

test("the + and = keys zoom in, the -, − and _ keys zoom out, and no other key zooms", () => {
  for (const key of ["+", "="]) assert.equal(keyZoom(press(key), null, "boxed"), ZOOM_STEP, key)
  for (const key of ["-", "−", "_"]) assert.equal(keyZoom(press(key), null, "boxed"), -ZOOM_STEP, key)
  for (const key of ["a", "0", "Escape", "ArrowUp", "constructor"]) assert.equal(keyZoom(press(key), null, "boxed"), null, key)
  assert.equal(keyZoom(press("+"), element("BUTTON"), "boxed"), ZOOM_STEP)
})

test("a zoom key with Ctrl, ⌘ or Alt is left to the browser, and one already handled is left alone", () => {
  assert.equal(keyZoom(press("+", { ctrlKey: true }), null, "boxed"), null)
  assert.equal(keyZoom(press("+", { metaKey: true }), null, "boxed"), null)
  assert.equal(keyZoom(press("-", { altKey: true }), null, "boxed"), null)
  assert.equal(keyZoom(press("+", { defaultPrevented: true }), null, "boxed"), null)
})

test("a + or − typed in a field, an editable text or an open menu does not zoom", () => {
  for (const tag of ["INPUT", "TEXTAREA", "SELECT"]) assert.equal(keyZoom(press("+"), element(tag), "boxed"), null, tag)
  assert.equal(keyZoom(press("+"), element("DIV", { isContentEditable: true }), "boxed"), null)
  assert.equal(keyZoom(press("-"), element("BUTTON", { inMenu: true }), "boxed"), null)
})

test("the zoom keys work only on the computer's figure, not on a phone or in an embedded figure", () => {
  assert.equal(keyZoom(press("+"), null, "boxed"), ZOOM_STEP)
  assert.equal(keyZoom(press("+"), null, "free"), null)
  assert.equal(keyZoom(press("-"), null, "free"), null)
})

test("the phrase and the legend zoom with the figure from the svg's own corner, their menus and notes undoing the zoom and the block's shrinking", () => {
  const toScreen = { a: 1.5, e: 130, f: 70 }
  assert.deepEqual(carriedStyle({ x: -10, y: -5, scale: 2 }, toScreen, { x: 100, y: 50 }, 0.5), { transform: "translate(-45px, -27.5px) scale(2)", unzoom: 1 })
  assert.deepEqual(carriedStyle(WHOLE_VIEW, toScreen, { x: 100, y: 50 }, 0.5), { transform: "", unzoom: 2 })
  assert.deepEqual(carriedStyle(WHOLE_VIEW, toScreen, { x: 100, y: 50 }, 1), { transform: "", unzoom: 1 })
})

test("a keyboard reveal slides the zoomed view by the screen's pixels in the svg's units, even past its room", () => {
  const view = { x: -10, y: -5, scale: 2 }
  assert.deepEqual(nudged(view, { x: 30, y: -12 }, 1.5), { x: 10, y: -13, scale: 2 })
  assert.deepEqual(nudged({ x: 0, y: 0, scale: 4 }, { x: 900, y: 900 }, 1), { x: 900, y: 900, scale: 4 })
})

test("a keyboard reveal leaves the whole view, or an svg with no size on the screen, as they are", () => {
  const view = { x: -10, y: -5, scale: 2 }
  assert.equal(nudged(WHOLE_VIEW, { x: 30, y: -12 }, 1.5), WHOLE_VIEW)
  assert.equal(nudged(view, { x: 30, y: -12 }, 0), view)
})

test("a glide on a computer has as many screen pixels of room each way as the zoomed figure can slide before its edges stop on the room's", () => {
  assert.deepEqual(slideRoom({ x: -1500, y: -1000, scale: 4 }, ROOMED, 2), { x: { below: 1920, above: 2880 }, y: { below: 1180, above: 1940 } })
  assert.deepEqual(slideRoom({ x: -60, y: -1590, scale: 4 }, ROOMED, 2), { x: { below: 4800, above: 0 }, y: { below: 0, above: 3120 } })
  assert.deepEqual(slideRoom({ x: 100, y: -2000, scale: 4 }, ROOMED, 1), { x: { below: 2560, above: 0 }, y: { below: 0, above: 1970 } })
})

test("a glide has no room on a computer's whole view, and all the room on a phone or before the room is measured", () => {
  const none = { below: 0, above: 0 }
  const any = { below: Infinity, above: Infinity }
  assert.deepEqual(slideRoom({ x: 0, y: 0, scale: 1 + 1e-3 }, ROOMED, 2), { x: none, y: none })
  assert.deepEqual(slideRoom({ x: 0, y: 0, scale: 1.01 }, DESKTOP, 2), { x: any, y: any })
  assert.deepEqual(slideRoom({ x: 0, y: 0, scale: 1 }, PHONE, 2), { x: any, y: any })
})

test("a pinch's glide has the scale's room each way, in natural log, up to 20 and down to the fitted figure or half of it on a phone", () => {
  assert.deepEqual(scaleRoom({ x: 0, y: 0, scale: 2 }, "desktop"), { below: Math.log(2), above: Math.log(10) })
  assert.deepEqual(scaleRoom({ x: 0, y: 0, scale: 2 }, "phone"), { below: Math.log(4), above: Math.log(10) })
  assert.deepEqual(scaleRoom({ x: 0, y: 0, scale: 25 }, "phone"), { below: Math.log(50), above: 0 })
  assert.deepEqual(scaleRoom({ x: 0, y: 0, scale: 0.9 }, "desktop"), { below: 0, above: Math.log(20 / 0.9) })
})
