import assert from "node:assert/strict"
import { test } from "node:test"
import { doubleClickZoom, inScreen, keyZoom, scaleRange, slid, WHOLE_VIEW, ZOOM_STEP, zoomedAround, zoomedIn, type KeyPress, type KeyTarget } from "./zoom.ts"

const CENTER = { x: 300, y: 200 }

test("a step doubles or halves the scale", () => {
  assert.equal(Math.exp(ZOOM_STEP), 2)
  assert.equal(doubleClickZoom({ shiftKey: false }), ZOOM_STEP)
  assert.equal(doubleClickZoom({ shiftKey: true }), -ZOOM_STEP)
})

test("zooming keeps the point under the pointer in place", () => {
  const view = zoomedAround({ x: -40, y: 10, scale: 1.5 }, CENTER, 2, "desktop")
  assert.equal(view.scale, 3)
  assert.equal((CENTER.x - view.x) / view.scale, (CENTER.x + 40) / 1.5)
  assert.equal((CENTER.y - view.y) / view.scale, (CENTER.y - 10) / 1.5)
})

test("on a computer the figure is never drawn smaller than fitted, and zooming back out to it shows it whole, unslid", () => {
  assert.equal(scaleRange("desktop").least, 1)
  assert.equal(zoomedAround({ x: -300, y: -200, scale: 2 }, CENTER, 0.25, "desktop"), WHOLE_VIEW)
  assert.equal(zoomedAround(WHOLE_VIEW, CENTER, 0.5, "desktop"), WHOLE_VIEW)
})

test("a glide ending on the fitted scale up to rounding shows the whole view, a hair above it does not", () => {
  assert.equal(zoomedAround({ x: -3, y: -2, scale: 2 }, CENTER, 1.0005 / 2, "desktop"), WHOLE_VIEW)
  assert.notEqual(zoomedAround({ x: -3, y: -2, scale: 2 }, CENTER, 1.002 / 2, "desktop"), WHOLE_VIEW)
  assert.equal(slid({ x: -3, y: -2, scale: 1 + 1e-3 }, { x: 0, y: 0 }, "desktop"), WHOLE_VIEW)
})

test("a phone still shrinks the figure to half and keeps it where it was slid", () => {
  assert.equal(scaleRange("phone").least, 0.5)
  assert.deepEqual(zoomedAround({ x: 0, y: 0, scale: 1 }, CENTER, 0.25, "phone"), { x: 150, y: 100, scale: 0.5 })
  assert.deepEqual(slid({ x: 0, y: 0, scale: 1 }, { x: 5, y: -7 }, "phone"), { x: 5, y: -7, scale: 1 })
})

test("the scale stops at 20 on either screen", () => {
  assert.equal(zoomedAround({ x: 0, y: 0, scale: 16 }, CENTER, 2, "desktop").scale, 20)
  assert.equal(zoomedAround({ x: 0, y: 0, scale: 16 }, CENTER, 2, "phone").scale, 20)
  assert.equal(scaleRange("desktop").most, 20)
})

test("on a computer the whole view does not slide, a zoomed one does", () => {
  assert.equal(slid(WHOLE_VIEW, { x: 20, y: 10 }, "desktop"), WHOLE_VIEW)
  assert.deepEqual(slid({ x: -100, y: -50, scale: 2 }, { x: 20, y: 10 }, "desktop"), { x: -80, y: -40, scale: 2 })
})

test("a view brought to a computer from a phone is never smaller than the whole view, and a zoomed one is kept", () => {
  assert.equal(inScreen({ x: 40, y: 20, scale: 0.6 }, "desktop"), WHOLE_VIEW)
  assert.deepEqual(inScreen({ x: -40, y: -20, scale: 2 }, "desktop"), { x: -40, y: -20, scale: 2 })
  assert.deepEqual(inScreen({ x: 40, y: 20, scale: 0.6 }, "phone"), { x: 40, y: 20, scale: 0.6 })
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
  for (const key of ["+", "="]) assert.equal(keyZoom(press(key), null), ZOOM_STEP, key)
  for (const key of ["-", "−", "_"]) assert.equal(keyZoom(press(key), null), -ZOOM_STEP, key)
  for (const key of ["a", "0", "Escape", "ArrowUp", "constructor"]) assert.equal(keyZoom(press(key), null), null, key)
  assert.equal(keyZoom(press("+"), element("BUTTON")), ZOOM_STEP)
})

test("a zoom key with Ctrl, ⌘ or Alt is left to the browser, and one already handled is left alone", () => {
  assert.equal(keyZoom(press("+", { ctrlKey: true }), null), null)
  assert.equal(keyZoom(press("+", { metaKey: true }), null), null)
  assert.equal(keyZoom(press("-", { altKey: true }), null), null)
  assert.equal(keyZoom(press("+", { defaultPrevented: true }), null), null)
})

test("a + or − typed in a field, an editable text or an open menu does not zoom", () => {
  for (const tag of ["INPUT", "TEXTAREA", "SELECT"]) assert.equal(keyZoom(press("+"), element(tag)), null, tag)
  assert.equal(keyZoom(press("+"), element("DIV", { isContentEditable: true })), null)
  assert.equal(keyZoom(press("-"), element("BUTTON", { inMenu: true })), null)
})
