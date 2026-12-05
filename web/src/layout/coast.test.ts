import assert from "node:assert/strict"
import { test } from "node:test"
import { createCoast, type Frames } from "./coast.ts"

// Frames that run only when `pass` moves the clock on, like requestAnimationFrame between two screen refreshes.
function screen() {
  let clock = 1000
  let handles = 0
  const waiting = new Map<number, () => void>()
  const frames: Frames = {
    request: callback => {
      handles += 1
      waiting.set(handles, callback)
      return handles
    },
    cancel: handle => waiting.delete(handle),
    now: () => clock,
  }
  const pass = (ms: number) => {
    clock += ms
    const due = [...waiting.values()]
    waiting.clear()
    for (const callback of due) callback()
  }
  return { frames, pass, waiting: () => waiting.size }
}

// A glide that logs each frame's span and is done once `last` is reached.
function logged(last: number) {
  const spans: (readonly [number, number])[] = []
  const frame = (from: number, to: number) => {
    spans.push([from, to])
    return to >= last
  }
  return { spans, frame }
}

function listening() {
  const page = new EventTarget()
  const figure = [new EventTarget(), new EventTarget()]
  return { page, figure }
}

test("a glide moves on each frame over the time since the frame before, counted from its start, until it is done", () => {
  const { frames, pass, waiting } = screen()
  const coast = createCoast(frames)
  const glide = logged(50)
  coast.start(glide.frame)
  pass(16)
  pass(17)
  pass(17)
  pass(16)
  assert.deepEqual(glide.spans, [[0, 16], [16, 33], [33, 50]])
  assert.equal(waiting(), 0)
})

test("a new glide replaces the one under way, and a stopped glide moves no more", () => {
  const { frames, pass, waiting } = screen()
  const coast = createCoast(frames)
  const first = logged(1000)
  const second = logged(1000)
  coast.start(first.frame)
  pass(16)
  coast.start(second.frame)
  pass(16)
  assert.deepEqual([first.spans, second.spans], [[[0, 16]], [[0, 16]]])
  coast.stop()
  pass(16)
  assert.deepEqual(second.spans, [[0, 16]])
  assert.equal(waiting(), 0)
})

test("a press anywhere on the page, of any button, stops the glide, and only that press is told it stopped one", () => {
  const { frames, pass } = screen()
  const coast = createCoast(frames)
  const { page, figure } = listening()
  coast.listen(page, figure)
  const glide = logged(1000)
  coast.start(glide.frame)
  const press = new Event("pointerdown")
  page.dispatchEvent(press)
  pass(16)
  assert.deepEqual(glide.spans, [])
  assert.equal(coast.halted(press), true)
  const next = new Event("pointerdown")
  page.dispatchEvent(next)
  assert.equal(coast.halted(next), false)
  assert.equal(coast.halted(press), true)
})

test("a press with no glide under way stops nothing", () => {
  const { frames } = screen()
  const coast = createCoast(frames)
  const { page, figure } = listening()
  coast.listen(page, figure)
  const press = new Event("pointerdown")
  page.dispatchEvent(press)
  assert.equal(coast.halted(press), false)
  coast.stop()
  assert.equal(coast.halted(press), false)
})

test("a wheel turn or Safari's pinch on the figure stops the glide, a move or Safari's pinch going on does not", () => {
  for (const type of ["wheel", "gesturestart"]) {
    for (const index of [0, 1]) {
      const { frames, pass } = screen()
      const coast = createCoast(frames)
      const { page, figure } = listening()
      coast.listen(page, figure)
      const glide = logged(1000)
      coast.start(glide.frame)
      for (const other of ["pointermove", "gesturechange", "keydown"]) figure[index]?.dispatchEvent(new Event(other))
      page.dispatchEvent(new Event(type))
      pass(16)
      assert.equal(glide.spans.length, 1, `${type} on the page`)
      figure[index]?.dispatchEvent(new Event(type))
      pass(16)
      assert.equal(glide.spans.length, 1, `${type} on the figure's ${index}`)
    }
  }
})

test("once the figure is forgotten its glide stops, and neither the page's presses nor the figure's wheel reach the coast", () => {
  const { frames, pass } = screen()
  const coast = createCoast(frames)
  const { page, figure } = listening()
  const forget = coast.listen(page, figure)
  const glide = logged(1000)
  coast.start(glide.frame)
  forget()
  pass(16)
  assert.deepEqual(glide.spans, [])
  const later = logged(1000)
  coast.start(later.frame)
  const press = new Event("pointerdown")
  page.dispatchEvent(press)
  for (const target of figure) for (const type of ["wheel", "gesturestart"]) target.dispatchEvent(new Event(type))
  pass(16)
  assert.equal(later.spans.length, 1)
  assert.equal(coast.halted(press), false)
})
