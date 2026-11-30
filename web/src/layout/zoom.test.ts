import assert from "node:assert/strict"
import { test } from "node:test"
import { doubleClickZoom, followingRoom, keyZoom, scaleRange, slid, WHOLE_VIEW, ZOOM_STEP, zoomedAround, zoomedIn, type KeyPress, type KeyTarget, type ZoomBounds } from "./zoom.ts"

const CENTER = { x: 300, y: 200 }
const DESKTOP: ZoomBounds = { screen: "desktop", room: null }
const PHONE: ZoomBounds = { screen: "phone", room: null }
const ROOM = { left: 20, top: 10, right: 820, bottom: 530 }
const ROOMED: ZoomBounds = { screen: "desktop", room: { area: ROOM, px: 1 } }

test("a step doubles or halves the scale, and a double-click on a computer zooms in, out with Shift", () => {
  assert.equal(Math.exp(ZOOM_STEP), 2)
  assert.equal(doubleClickZoom({ shiftKey: false }, "desktop", false), ZOOM_STEP)
  assert.equal(doubleClickZoom({ shiftKey: true }, "desktop", false), -ZOOM_STEP)
})

test("a double-click on a deputy, or on a phone, does not zoom", () => {
  assert.equal(doubleClickZoom({ shiftKey: false }, "desktop", true), null)
  assert.equal(doubleClickZoom({ shiftKey: true }, "desktop", true), null)
  assert.equal(doubleClickZoom({ shiftKey: false }, "phone", false), null)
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
    assert.ok(view.x <= ROOM.left * (1 - scale) && view.x >= ROOM.right * (1 - scale), `x at ${scale}`)
    assert.ok(view.y <= ROOM.top * (1 - scale) && view.y >= ROOM.bottom * (1 - scale), `y at ${scale}`)
  }
  assert.ok(Math.abs(view.x) < 2 && Math.abs(view.y) < 2, JSON.stringify(view))
  assert.equal(zoomedAround(view, middle, 1 / view.scale, ROOMED), WHOLE_VIEW)
})

test("a zoomed figure follows its room on the screen, by as many pixels as the room moved, though the svg's own scale changed", () => {
  const from = { area: ROOM, px: 0.8 }
  const to = { area: { left: -280, top: 100, right: 920, bottom: 880 }, px: 1.2 }
  const view = { x: -400, y: -300, scale: 3 }
  const followed = followingRoom(view, from, { screen: "desktop", room: to })
  const onScreen = (v: typeof view, px: number, p: { x: number; y: number }) => ({ x: (v.x + v.scale * p.x) / px, y: (v.y + v.scale * p.y) / px })
  const dot = { x: 500, y: 300 }
  const relaid = { x: to.area.left + (dot.x - ROOM.left) * 1.5, y: to.area.top + (dot.y - ROOM.top) * 1.5 }
  const roomMoved = { x: to.area.left / to.px - ROOM.left / from.px, y: to.area.top / to.px - ROOM.top / from.px }
  const was = onScreen(view, from.px, dot)
  const is = onScreen(followed, to.px, relaid)
  assert.ok(Math.abs(is.x - (was.x + roomMoved.x)) < 1e-9 && Math.abs(is.y - (was.y + roomMoved.y)) < 1e-9, JSON.stringify({ was, is, roomMoved }))
  assert.deepEqual(followingRoom(view, from, { screen: "desktop", room: from }), view)
  assert.deepEqual(followingRoom(view, null, ROOMED), view)
})

test("a phone still shrinks the figure to half and keeps it where it was slid, its room not followed", () => {
  const phoneRoomed: ZoomBounds = { screen: "phone", room: { area: ROOM, px: 1 } }
  assert.equal(scaleRange("phone").least, 0.5)
  assert.deepEqual(zoomedAround({ x: 0, y: 0, scale: 1 }, CENTER, 0.25, phoneRoomed), { x: 150, y: 100, scale: 0.5 })
  assert.deepEqual(slid({ x: 0, y: 0, scale: 2 }, { x: 5, y: -7 }, phoneRoomed), { x: 5, y: -7, scale: 2 })
  assert.deepEqual(followingRoom({ x: -40, y: -20, scale: 2 }, { area: { ...ROOM, left: 0 }, px: 2 }, phoneRoomed), { x: -40, y: -20, scale: 2 })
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
