import assert from "node:assert/strict"
import { test } from "node:test"
import type { Point } from "../preview/placement.ts"
import {
  AT_REST,
  deadline,
  gestureSettings,
  instant,
  pressing,
  readPointer,
  readPressAnywhere,
  step,
  type GestureEffect,
  type GestureInput,
  type GestureSettings,
  type GestureState,
  type Instant,
  type Motion,
  type PointerId,
  type PointerSample,
  type Tap,
} from "./gestures.ts"

type Target = string | null

const WAITING: GestureSettings = gestureSettings({ tapWaitMs: 300, oneFingerPxPerDoubling: 128, inertia: true }, "full")
const AT_ONCE: GestureSettings = { ...WAITING, finger: { ...WAITING.finger, waits: false } }

function sample(type: string, pointerId: number, x: number, y: number, extra: Partial<PointerSample> = {}): PointerSample {
  return { type, pointerId, pointerType: "touch", button: 0, buttons: 1, timeStamp: 0, clientX: x, clientY: y, shiftKey: false, ...extra }
}

function read(event: PointerSample, target: Target = null, gliding = false): GestureInput<Target> {
  return readPointer(event, () => target, gliding) ?? assert.fail(`${event.type} read as nothing`)
}

const down = (id: number, pointerType: string, x: number, y: number, time: number) => read(sample("pointerdown", id, x, y, { pointerType, timeStamp: time }))
const stopping = (id: number, pointerType: string, x: number, y: number, time: number) => read(sample("pointerdown", id, x, y, { pointerType, timeStamp: time }), null, true)
const move = (id: number, x: number, y: number, extra: Partial<PointerSample> = {}) => read(sample("pointermove", id, x, y, extra))
const moveAt = (id: number, x: number, y: number, time: number) => move(id, x, y, { timeStamp: time })
const up = (id: number, x: number, y: number, time: number, target: Target = null, shiftKey = false) => read(sample("pointerup", id, x, y, { timeStamp: time, shiftKey }), target)
const cancel = (id: number) => read(sample("pointercancel", id, 0, 0))
const tick = (time: number): GestureInput<Target> => ({ kind: "tick", time: instant(time) })
const OUTSIDE: GestureInput<Target> = { kind: "outside" }

// `waits` lists what each `waiting` effect showed, kept apart from the other effects.
type Run = { readonly state: GestureState<Target>; readonly effects: readonly GestureEffect<Target>[]; readonly waits: readonly (Tap<Target> | null)[] }

function run(inputs: readonly GestureInput<Target>[], settings = WAITING, from: GestureState<Target> = AT_REST): Run {
  return inputs.reduce<Run>(
    ({ state, effects, waits }, input) => {
      const next = step(state, input, settings)
      const shown = next.effects.flatMap(effect => (effect.kind === "waiting" ? [effect.tap] : []))
      return { state: next.state, effects: [...effects, ...next.effects.filter(effect => effect.kind !== "waiting")], waits: [...waits, ...shown] }
    },
    { state: from, effects: [], waits: [] },
  )
}

const effectsOf = (inputs: readonly GestureInput<Target>[], settings = WAITING) => run(inputs, settings).effects

const tap = (at: Point, pointer: Tap<Target>["pointer"], target: Target = null): GestureEffect<Target> => ({ kind: "tap", at, pointer, target })
const START = { kind: "gesture", active: true }
const END = { kind: "gesture", active: false }

test("a press, a move, a lift and a cancel are read with their pointer, place and time, the deputy looked for only where the pointer is lifted", () => {
  const looked: Point[] = []
  const targetAt = (client: Point) => {
    looked.push(client)
    return "PA1"
  }
  const event = { pointerId: 7, pointerType: "touch", button: 0, buttons: 1, timeStamp: 120, clientX: 30, clientY: 40, shiftKey: true }
  assert.deepEqual(readPointer({ ...event, type: "pointerdown" }, targetAt, false), { kind: "down", id: 7, pointer: "touch", at: { x: 30, y: 40 }, time: 120, stopsGlide: false })
  assert.deepEqual(readPointer({ ...event, type: "pointerdown" }, targetAt, true), { kind: "down", id: 7, pointer: "touch", at: { x: 30, y: 40 }, time: 120, stopsGlide: true })
  assert.deepEqual(readPointer({ ...event, type: "pointermove", button: -1 }, targetAt, true), { kind: "move", id: 7, at: { x: 30, y: 40 }, time: 120, released: false })
  assert.deepEqual(readPointer({ ...event, type: "pointercancel" }, targetAt, true), { kind: "cancel", id: 7 })
  assert.deepEqual(looked, [])
  assert.deepEqual(readPointer({ ...event, type: "pointerup" }, targetAt, true), { kind: "up", id: 7, at: { x: 30, y: 40 }, time: 120, target: "PA1", shift: true })
  assert.deepEqual(looked, [{ x: 30, y: 40 }])
  assert.equal(readPointer({ ...event, type: "pointerover" }, targetAt, false), null)
})

test("a pen presses like a finger, and a pointer the browser cannot name like a mouse", () => {
  const kindOf = (pointerType: string) => {
    const input = down(1, pointerType, 0, 0, 0)
    return input.kind === "down" ? input.pointer : assert.fail(input.kind)
  }
  assert.equal(kindOf("touch"), "touch")
  assert.equal(kindOf("pen"), "pen")
  assert.equal(kindOf("mouse"), "mouse")
  assert.equal(kindOf(""), "mouse")
  assert.deepEqual(effectsOf([down(1, "pen", 0, 0, 0), up(1, 0, 0, 10)]), [])
  assert.deepEqual(effectsOf([down(1, "", 0, 0, 0), up(1, 0, 0, 10)]), [tap({ x: 0, y: 0 }, "mouse")])
})

test("a press with another button than the main one is no gesture", () => {
  for (const button of [1, 2, 5]) assert.equal(readPointer(sample("pointerdown", 1, 0, 0, { pointerType: "mouse", button }), () => null, false), null)
})

test("a mouse click taps at once, on the deputy under the pointer where the button comes up", () => {
  assert.deepEqual(effectsOf([down(1, "mouse", 10, 10, 0), up(1, 12, 11, 50, "PA1")]), [tap({ x: 12, y: 11 }, "mouse", "PA1")])
})

test("while fingers do not wait, a finger taps at once like a click, and a second quick tap is only another tap", () => {
  const twice = run([down(1, "touch", 10, 10, 0), up(1, 10, 10, 50, "PA1"), down(2, "touch", 10, 10, 100), up(2, 10, 10, 150, "PA2")], AT_ONCE)
  assert.deepEqual(twice.effects, [tap({ x: 10, y: 10 }, "touch", "PA1"), tap({ x: 10, y: 10 }, "touch", "PA2")])
  assert.equal(deadline(twice.state), null)
})

test("a finger tap waits until the end of the wait after the lift, and goes off then with the deputy under the finger at the lift", () => {
  const lifted = run([down(1, "pen", 10, 10, 0), up(1, 11, 12, 100, "PA1")])
  assert.deepEqual(lifted.effects, [])
  assert.equal(deadline(lifted.state), 400)
  assert.deepEqual(run([tick(399)], WAITING, lifted.state).effects, [])
  const due = run([tick(400)], WAITING, lifted.state)
  assert.deepEqual(due.effects, [tap({ x: 11, y: 12 }, "pen", "PA1")])
  assert.equal(deadline(due.state), null)
  assert.deepEqual(run([tick(900)], WAITING, due.state).effects, [])
})

test("a second press near the first tap and in time takes its place: lifted, it double-taps on the deputy under it and nothing else goes off", () => {
  const near = run([down(1, "touch", 100, 100, 0), up(1, 100, 100, 100, "PA1"), down(2, "touch", 124, 132, 399)])
  assert.deepEqual(near.effects, [])
  assert.equal(deadline(near.state), null)
  const doubled = run([up(2, 125, 133, 450, "PA2", true), tick(1000)], WAITING, near.state)
  assert.deepEqual(doubled.effects, [{ kind: "doubleTap", at: { x: 125, y: 133 }, pointer: "touch", target: "PA2", shift: true }])
})

test("a finger tap shows as waiting, with the deputy under the finger at the lift, from the lift until it goes off or a second press takes its place", () => {
  const waiting = tap({ x: 11, y: 12 }, "touch", "PA1")
  const pressed = run([down(1, "touch", 10, 10, 0)])
  assert.deepEqual(pressed.waits, [])
  const lifted = run([up(1, 11, 12, 100, "PA1")], WAITING, pressed.state)
  assert.deepEqual(lifted.waits, [waiting])
  assert.deepEqual(run([tick(399), move(2, 0, 0)], WAITING, lifted.state).waits, [])
  const due = step(lifted.state, tick(400), WAITING)
  assert.deepEqual(due.effects, [waiting, { kind: "waiting", tap: null }])
  assert.deepEqual(run([down(2, "touch", 10, 10, 200)], WAITING, lifted.state).waits, [null])
  assert.deepEqual(run([down(2, "touch", 200, 10, 200)], WAITING, lifted.state).waits, [null])
  assert.deepEqual(run([OUTSIDE], WAITING, lifted.state).waits, [null])
  assert.deepEqual(run([down(1, "mouse", 10, 10, 0), up(1, 10, 10, 50, "PA1")]).waits, [])
})

test("a second press too far from the first tap, too late or with a mouse sends the first tap at once, then counts on its own", () => {
  const first = [down(1, "touch", 100, 100, 0), up(1, 100, 100, 100, "PA1")]
  const firstTap = tap({ x: 100, y: 100 }, "touch", "PA1")
  const far = run([...first, down(2, "touch", 124, 133, 200)])
  assert.deepEqual(far.effects, [firstTap])
  assert.deepEqual(run([up(2, 124, 133, 250, "PA2"), tick(550)], WAITING, far.state).effects, [tap({ x: 124, y: 133 }, "touch", "PA2")])
  assert.deepEqual(effectsOf([...first, down(2, "touch", 100, 100, 400), up(2, 100, 100, 450), tick(750)]), [firstTap, tap({ x: 100, y: 100 }, "touch")])
  assert.deepEqual(effectsOf([...first, down(2, "mouse", 100, 100, 200), up(2, 100, 100, 250)]), [firstTap, tap({ x: 100, y: 100 }, "mouse")])
})

test("four quick finger taps double-tap twice", () => {
  const taps = [0, 1, 2, 3].flatMap(i => [down(i, "touch", 50, 50, i * 100), up(i, 50, 50, i * 100 + 50)])
  const doubleTap = { kind: "doubleTap", at: { x: 50, y: 50 }, pointer: "touch", target: null, shift: false }
  assert.deepEqual(effectsOf([...taps, tick(2000)]), [doubleTap, doubleTap])
})

test("a touch outside the figure sends the waiting tap at once, and keeps a click outside from making a double click", () => {
  const sent = run([down(1, "touch", 10, 10, 0), up(1, 10, 10, 50, "PA1"), OUTSIDE])
  assert.deepEqual(sent.effects, [tap({ x: 10, y: 10 }, "touch", "PA1")])
  assert.deepEqual(run([tick(350)], WAITING, sent.state).effects, [])
  const clicks = effectsOf([down(1, "mouse", 10, 10, 0), up(1, 10, 10, 50), OUTSIDE, down(2, "mouse", 10, 10, 100), up(2, 10, 10, 150)])
  assert.ok(clicks.every(effect => effect.kind === "tap"))
  const pressed = run([down(1, "touch", 10, 10, 0)])
  assert.equal(run([OUTSIDE], WAITING, pressed.state).state, pressed.state)
})

test("two mouse clicks near and in time tap twice, then double-tap with Shift as it was; the next click starts afresh", () => {
  const click = (id: number, x: number, time: number, shift = false) => [down(id, "mouse", x, 20, time), up(id, x, 20, time + 50, "PA1", shift)]
  const clickAt = tap({ x: 20, y: 20 }, "mouse", "PA1")
  const doubleClick = (shift: boolean) => ({ kind: "doubleTap", at: { x: 20, y: 20 }, pointer: "mouse", target: "PA1", shift })
  assert.deepEqual(effectsOf([...click(1, 20, 0), ...click(2, 20, 549, true)]), [clickAt, clickAt, doubleClick(true)])
  assert.deepEqual(effectsOf([...click(1, 20, 0), ...click(2, 20, 100), ...click(3, 20, 200), ...click(4, 20, 300)]), [clickAt, clickAt, doubleClick(false), clickAt, clickAt, doubleClick(false)])
})

test("a click too late or too far from the last one is a single click", () => {
  const first = [down(1, "mouse", 20, 20, 0), up(1, 20, 20, 50)]
  const kinds = (inputs: readonly GestureInput<Target>[]) => effectsOf(inputs).map(effect => effect.kind)
  assert.deepEqual(kinds([...first, down(2, "mouse", 20, 20, 550), up(2, 20, 20, 600)]), ["tap", "tap"])
  assert.deepEqual(kinds([...first, down(2, "mouse", 24, 23, 100), up(2, 24, 23, 150)]), ["tap", "tap"])
  assert.deepEqual(kinds([...first, down(2, "mouse", 24, 20, 100), up(2, 24, 20, 150)]), ["tap", "tap", "doubleTap"])
})

test("a press that leaves its slop pans from where it left it, never taps, and ends the gesture when lifted", () => {
  const mouse = run([down(1, "mouse", 0, 0, 0), move(1, 3, 0)])
  assert.deepEqual(mouse.effects, [])
  assert.ok(pressing(mouse.state))
  const dragged = run([move(1, 4, 0), move(1, 10, 5), up(1, 10, 5, 100), tick(1000)], WAITING, mouse.state)
  assert.deepEqual(dragged.effects, [START, { kind: "pan", from: { x: 3, y: 0 }, to: { x: 4, y: 0 }, factor: 1 }, { kind: "pan", from: { x: 4, y: 0 }, to: { x: 10, y: 5 }, factor: 1 }, END])
  assert.ok(!pressing(dragged.state))
  assert.deepEqual(effectsOf([down(1, "touch", 0, 0, 0), move(1, 0, 7), up(1, 0, 7, 50), tick(400)]), [tap({ x: 0, y: 7 }, "touch")])
  assert.deepEqual(effectsOf([down(1, "touch", 0, 0, 0), move(1, 0, 8), up(1, 0, 8, 50), tick(400)]), [START, { kind: "pan", from: { x: 0, y: 0 }, to: { x: 0, y: 8 }, factor: 1 }, END])
})

test("pointers pinch by the ratio of the first two's spread, around the move of the centre of them all", () => {
  const pinched = run([down(1, "touch", 0, 0, 0), down(2, "touch", 100, 0, 10), move(2, 104, 0), move(2, 110, 0)])
  assert.deepEqual(pinched.effects, [START, { kind: "pan", from: { x: 52, y: 0 }, to: { x: 55, y: 0 }, factor: 110 / 104 }])
  const third = run([down(3, "touch", 0, 30, 100), move(3, 0, 60)], WAITING, pinched.state)
  assert.deepEqual(third.effects, [{ kind: "pan", from: { x: 110 / 3, y: 10 }, to: { x: 110 / 3, y: 20 }, factor: 1 }])
  const lastOne = run([up(1, 0, 0, 200), up(3, 0, 60, 210), move(2, 120, 10)], WAITING, third.state)
  assert.deepEqual(lastOne.effects, [{ kind: "pan", from: { x: 110, y: 0 }, to: { x: 120, y: 10 }, factor: 1 }])
  assert.deepEqual(run([up(2, 120, 10, 300)], WAITING, lastOne.state).effects, [END])
})

test("a second pointer starts a pinch only once one of them leaves its slop, and after a lift the other one pans alone", () => {
  const pressed = run([down(1, "touch", 0, 0, 0), down(2, "touch", 100, 0, 10), move(1, 7, 0), up(1, 7, 0, 400)])
  assert.deepEqual(pressed.effects, [])
  assert.deepEqual(run([move(2, 100, 8)], WAITING, pressed.state).effects, [START, { kind: "pan", from: { x: 100, y: 0 }, to: { x: 100, y: 8 }, factor: 1 }])
  assert.deepEqual(effectsOf([down(1, "mouse", 0, 0, 0), down(2, "touch", 100, 0, 10), move(2, 100, 8)]), [START, { kind: "pan", from: { x: 50, y: 0 }, to: { x: 50, y: 4 }, factor: Math.hypot(100, 8) / 100 }])
})

test("three fingers pressed pinch once one of them leaves its slop, around the centre of all three", () => {
  const effects = effectsOf([down(1, "touch", 0, 0, 0), down(2, "touch", 60, 0, 10), down(3, "touch", 30, 30, 20), move(3, 30, 60)])
  assert.deepEqual(effects, [START, { kind: "pan", from: { x: 30, y: 10 }, to: { x: 30, y: 20 }, factor: 1 }])
})

test("two pointers pan without zooming on the move where they part from one point or come to one", () => {
  assert.deepEqual(effectsOf([down(1, "touch", 0, 0, 0), down(2, "touch", 0, 0, 10), move(2, 10, 0)]), [START, { kind: "pan", from: { x: 0, y: 0 }, to: { x: 5, y: 0 }, factor: 1 }])
  const apart = run([down(1, "touch", 0, 0, 0), down(2, "touch", 20, 0, 10), move(2, 10, 0)])
  assert.deepEqual(run([move(2, 0, 0)], WAITING, apart.state).effects, [{ kind: "pan", from: { x: 5, y: 0 }, to: { x: 0, y: 0 }, factor: 1 }])
})

test("two fingers lifted within the wait after the first press, neither out of its slop, tap with two fingers between where they were", () => {
  const twoFingerTap = { kind: "twoFingerTap", at: { x: 52, y: 25 } }
  const pressed = [down(1, "touch", 0, 0, 0), move(1, 4, 0), down(2, "pen", 100, 50, 50), up(1, 4, 0, 100)]
  assert.deepEqual(effectsOf([...pressed, up(2, 100, 50, 299), tick(1000)]), [twoFingerTap])
  assert.deepEqual(effectsOf([...pressed, up(2, 100, 50, 300), tick(1000)]), [])
  assert.deepEqual(effectsOf([...pressed, up(2, 100, 50, 200)], AT_ONCE), [])
  assert.deepEqual(effectsOf([down(1, "touch", 0, 0, 0), down(2, "touch", 100, 50, 10), down(3, "touch", 50, 50, 20), up(1, 0, 0, 50), up(2, 100, 50, 60), up(3, 50, 50, 70)]), [])
  assert.deepEqual(effectsOf([down(1, "touch", 0, 0, 0), down(2, "mouse", 100, 50, 10), up(1, 0, 0, 50), up(2, 100, 50, 60)]), [])
  assert.deepEqual(effectsOf([down(1, "mouse", 0, 0, 0), down(2, "touch", 100, 50, 10), up(1, 0, 0, 50), up(2, 100, 50, 60)]), [])
})

test("a double tap held and dragged zooms around the second press, in from moving down, a doubling every 128 px from where it left the slop", () => {
  const held = run([down(1, "touch", 100, 100, 0), up(1, 100, 100, 50), down(2, "touch", 100, 100, 100), move(2, 100, 107)])
  assert.deepEqual(held.effects, [])
  const dragged = run([move(2, 100, 108), move(2, 100, -20), move(2, 100, 44), up(2, 100, 44, 900), tick(2000)], WAITING, held.state)
  assert.deepEqual(dragged.effects, [
    START,
    { kind: "zoom", around: { x: 100, y: 100 }, logFactor: Math.LN2 / 128 },
    { kind: "zoom", around: { x: 100, y: 100 }, logFactor: -Math.LN2 },
    { kind: "zoom", around: { x: 100, y: 100 }, logFactor: Math.LN2 / 2 },
    END,
  ])
})

test("a second pointer on a double tap drops it and the tap before, and on a one-finger zoom turns it into a pinch", () => {
  const second = [down(1, "touch", 50, 50, 0), up(1, 50, 50, 50), down(2, "touch", 50, 50, 100)]
  assert.deepEqual(effectsOf([...second, down(3, "touch", 150, 50, 110), up(2, 50, 50, 150), up(3, 150, 50, 160), tick(2000)]), [])
  const pinching = run([...second, move(2, 50, 70), down(3, "touch", 150, 70, 300), move(3, 160, 70), up(2, 50, 70, 400), up(3, 160, 70, 410)])
  assert.deepEqual(pinching.effects.slice(2), [{ kind: "pan", from: { x: 100, y: 70 }, to: { x: 105, y: 70 }, factor: 110 / 100 }, END])
})

test("a cancel drops every pointer and the second press of a double tap: nothing goes off, and a running gesture ends", () => {
  assert.deepEqual(effectsOf([down(1, "touch", 0, 0, 0), cancel(1), up(1, 0, 0, 50), tick(1000)]), [])
  assert.deepEqual(effectsOf([down(1, "touch", 0, 0, 0), up(1, 0, 0, 50), down(2, "touch", 0, 0, 100), cancel(2), up(2, 0, 0, 150), tick(1000)]), [])
  const panning = run([down(1, "mouse", 0, 0, 0), down(2, "touch", 50, 0, 10), move(2, 60, 0), cancel(1)])
  assert.deepEqual(panning.effects.slice(2), [END])
  assert.ok(!pressing(panning.state))
  assert.deepEqual(run([move(2, 70, 0), up(2, 70, 0, 100)], WAITING, panning.state).effects, [{ kind: "hover" }])
  assert.deepEqual(effectsOf([down(1, "touch", 0, 0, 0), up(1, 0, 0, 50), down(2, "touch", 0, 0, 100), move(2, 0, 20), cancel(2)]).slice(-1), [END])
  assert.deepEqual(effectsOf([down(1, "touch", 0, 0, 0), up(1, 0, 0, 50), cancel(1), tick(350)]), [tap({ x: 0, y: 0 }, "touch")])
})

test("a mouse move with the button up drops the press whose release was lost: no tap, no pan, a drag ends, and the pointer hovers", () => {
  const released = { pointerType: "mouse", buttons: 0 }
  const lost = run([down(1, "mouse", 0, 0, 0), move(1, 1, 0, released)])
  assert.deepEqual(lost.effects, [{ kind: "hover" }])
  assert.ok(!pressing(lost.state))
  assert.deepEqual(run([move(1, 30, 0, released), up(1, 30, 0, 100)], WAITING, lost.state).effects, [{ kind: "hover" }])
  const dragged = run([down(1, "mouse", 0, 0, 0), move(1, 10, 0, { pointerType: "mouse" }), move(1, 20, 0, released), move(1, 40, 0, released)])
  assert.deepEqual(dragged.effects.slice(2), [END, { kind: "hover" }, { kind: "hover" }])
  assert.deepEqual(effectsOf([down(1, "mouse", 0, 0, 0), move(1, 1, 0, { pointerType: "mouse", buttons: 3 }), up(1, 1, 0, 50)]), [tap({ x: 1, y: 0 }, "mouse")])
})

test("only a mouse, or a pointer read as one, moves released with its main button up", () => {
  const releasedOf = (pointerType: string, buttons: number) => {
    const input = move(1, 0, 0, { pointerType, buttons })
    return input.kind === "move" ? input.released : assert.fail(input.kind)
  }
  assert.deepEqual(
    [releasedOf("mouse", 0), releasedOf("", 0), releasedOf("mouse", 2), releasedOf("mouse", 1), releasedOf("mouse", 3), releasedOf("touch", 0), releasedOf("pen", 0)],
    [true, true, true, false, false, false, false],
  )
})

test("a press anywhere on the page but on the figure is read as outside it", () => {
  const figure = { contains: (node: string) => node.startsWith("figure") }
  assert.equal(readPressAnywhere(figure, "figure dot"), null)
  assert.deepEqual(readPressAnywhere(figure, "legend"), { kind: "outside" })
  assert.deepEqual(readPressAnywhere(figure, null), { kind: "outside" })
  assert.deepEqual(readPressAnywhere(null, "figure dot"), { kind: "outside" })
})

test("the settings set how long a finger tap waits and how many pixels a held double tap drags to double the zoom", () => {
  const tuned = gestureSettings({ tapWaitMs: 123, oneFingerPxPerDoubling: 77, inertia: true }, "full")
  const lifted = run([down(1, "touch", 100, 100, 0), up(1, 100, 100, 50)], tuned)
  assert.equal(deadline(lifted.state), 173)
  assert.deepEqual(run([tick(172)], tuned, lifted.state).effects, [])
  const zoomed = run([down(2, "touch", 100, 100, 150), move(2, 100, 108), move(2, 100, 185)], tuned, lifted.state)
  assert.deepEqual(zoomed.effects.slice(-1), [{ kind: "zoom", around: { x: 100, y: 100 }, logFactor: Math.LN2 }])
})

test("a pointer that is not pressed hovers when it moves and changes nothing when lifted or cancelled, whatever is pressed", () => {
  const states: Record<string, readonly GestureInput<Target>[]> = {
    idle: [],
    waiting: [down(1, "touch", 0, 0, 0), up(1, 0, 0, 10)],
    clicking: [down(1, "mouse", 0, 0, 0)],
    touching: [down(1, "touch", 0, 0, 0)],
    secondPress: [down(1, "touch", 0, 0, 0), up(1, 0, 0, 10), down(2, "touch", 0, 0, 20)],
    oneFingerZoom: [down(1, "touch", 0, 0, 0), up(1, 0, 0, 10), down(2, "touch", 0, 0, 20), move(2, 0, 30)],
    several: [down(1, "touch", 0, 0, 0), down(2, "touch", 50, 0, 10)],
    moving: [down(1, "touch", 0, 0, 0), move(1, 0, 30)],
  }
  for (const [name, inputs] of Object.entries(states)) {
    const { state } = run(inputs)
    assert.deepEqual(step(state, move(9, 5, 5), WAITING), { state, effects: [{ kind: "hover" }] }, name)
    for (const untracked of [up(9, 5, 5, 15), cancel(9)]) {
      const after = step(state, untracked, WAITING)
      assert.equal(after.state, state, name)
      assert.deepEqual(after.effects, [], name)
    }
    assert.equal(pressing(state), name !== "idle" && name !== "waiting", name)
    assert.equal(deadline(state), name === "waiting" ? 310 : null, name)
  }
})

export function impossible(id: PointerId, time: Instant, fingerTap: Tap<Target> & { readonly pointer: "touch" }, at: Point): readonly unknown[] {
  const named: string = "touch"
  // @ts-expect-error a pointer kind is one of the browser's three, never a raw string
  const rawKind: GestureInput<Target> = { kind: "down", id, pointer: named, at, time, stopsGlide: false }
  // @ts-expect-error a press always says whether it stops a glide, which makes it no tap
  const unsaid: GestureInput<Target> = { kind: "down", id, pointer: "touch", at, time }
  // @ts-expect-error a move always carries its time, which measures a fling's speed
  const timeless: GestureInput<Target> = { kind: "move", id, at, released: false }
  // @ts-expect-error motion is full or reduced by the system, nothing else
  const unknownMotion: Motion = "none"
  // @ts-expect-error a mouse tap never waits
  const mouseWaits: GestureState<Target> = { kind: "waiting", tap: { ...fingerTap, pointer: "mouse" }, until: time }
  // @ts-expect-error a tap always says what was under the pointer at the lift, a deputy or nothing
  const blindTap: GestureEffect<Target> = { kind: "tap", at, pointer: "touch" }
  // @ts-expect-error a lift always says what is under the pointer
  const blindLift: GestureInput<Target> = { kind: "up", id, at, time, shift: false }
  // @ts-expect-error the second press of a double tap keeps its anchor
  const loose: GestureState<Target> = { kind: "secondPress", pointer: { id, pointer: "touch", start: at, since: time, at } }
  // @ts-expect-error a one-finger zoom keeps its anchor
  const adrift: GestureState<Target> = { kind: "oneFingerZoom", pointer: { id, pointer: "touch", start: at, since: time, at } }
  // @ts-expect-error a mouse press is no finger's
  const fingerClick: GestureState<Target> = { kind: "clicking", pointer: { id, pointer: "touch", start: at, since: time, at }, secondClick: false }
  // @ts-expect-error a gesture under way holds a pointer at least
  const empty: GestureState<Target> = { kind: "moving", pointers: [], trail: [{ time, centre: at, spread: 0 }], lifted: null }
  // @ts-expect-error a time is read from the clock, not any number
  const anyTime: GestureInput<Target> = { kind: "tick", time: 400 }
  // @ts-expect-error a pointer id is read from the browser, not any number
  const anyId: GestureInput<Target> = { kind: "cancel", id: 1 }
  return [rawKind, unsaid, timeless, unknownMotion, mouseWaits, blindTap, blindLift, loose, adrift, fingerClick, empty, anyTime, anyId]
}

const fling = (x: number, y: number): GestureEffect<Target> => ({ kind: "fling", velocity: { x, y } })
const lastEffect = (inputs: readonly GestureInput<Target>[], settings = WAITING) => effectsOf(inputs, settings).at(-1)

// Leaves the slop at 10 ms, races to 100 px at 20 ms, then slows: 20 px from 150 to 200 ms, 80 px from 200 to 250 ms.
const RACED = [down(1, "mouse", 0, 0, 0), moveAt(1, 5, 10, 10), moveAt(1, 50, 100, 20), moveAt(1, 55, 110, 150), moveAt(1, 65, 130, 200), moveAt(1, 105, 210, 250)]

test("a drag released in motion is flung at its speed over its last 100 ms of moves, after the end of the gesture", () => {
  assert.deepEqual(effectsOf([...RACED, up(1, 105, 210, 260)]).slice(-2), [END, fling(0.5, 1)])
  const touched = [down(1, "touch", 0, 0, 0), moveAt(1, 0, 10, 10), moveAt(1, 0, 40, 60), moveAt(1, -30, 90, 110)]
  assert.deepEqual(lastEffect([...touched, up(1, -30, 90, 120)]), fling(-0.3, 0.8))
})

test("a drag released more than 50 ms after its last move is let go where it stands", () => {
  assert.deepEqual(lastEffect([...RACED, up(1, 105, 210, 300)]), fling(0.5, 1))
  assert.deepEqual(lastEffect([...RACED, up(1, 105, 210, 301)]), END)
})

test("a drag slower than 0.3 px per ms is let go where it stands", () => {
  const slow = (y: number) => [down(1, "touch", 0, 0, 0), moveAt(1, 0, 10, 10), moveAt(1, 0, y, 110), up(1, 0, y, 115)]
  assert.deepEqual(lastEffect(slow(40)), fling(0, 0.3))
  assert.deepEqual(lastEffect(slow(39)), END)
})

test("a drag pressed and moved at a single instant has no speed to throw", () => {
  assert.deepEqual(lastEffect([down(1, "touch", 0, 0, 10), moveAt(1, 0, 10, 10), moveAt(1, 0, 90, 10), up(1, 0, 90, 20)]), END)
})

test("a flick of a single move is measured from its press, when pressed within the last 100 ms", () => {
  for (const press of [down(1, "touch", 0, 0, 0), down(1, "mouse", 0, 0, 0), stopping(1, "touch", 0, 0, 0)]) {
    assert.deepEqual(lastEffect([press, moveAt(1, 0, 60, 20), up(1, 0, 60, 24)]), fling(0, 3), press.kind)
  }
  assert.deepEqual(lastEffect([down(1, "touch", 0, 0, 0), moveAt(1, 0, 60, 100), up(1, 0, 60, 104)]), fling(0, 0.6))
  assert.deepEqual(lastEffect([down(1, "touch", 0, 0, 0), moveAt(1, 0, 60, 101), up(1, 0, 60, 105)]), END)
})

test("a fling faster than 4 px per ms is thrown at 4, in its own direction", () => {
  const thrown = lastEffect([down(1, "touch", 0, 0, 0), moveAt(1, 0, 10, 10), moveAt(1, 60, 80, 20), up(1, 60, 80, 25)])
  assert.equal(thrown?.kind, "fling")
  assert.ok(Math.abs(thrown.velocity.x - 2.4) < 1e-12 && Math.abs(thrown.velocity.y - 3.2) < 1e-12, JSON.stringify(thrown))
})

// Fingers 110 px apart when the pinch leaves its slop at 10 ms, `spread` px apart at 110 ms, centred on half of it.
const pinch = (spread: number) => [down(1, "touch", 0, 0, 0), down(2, "touch", 100, 0, 0), moveAt(2, 110, 0, 10), moveAt(2, spread, 0, 110)]

test("a pinch whose fingers come up within 100 ms of each other prolongs the zoom around its last centre, and throws no drag", () => {
  const rate = Math.log(121 / 110) / 100
  const pinched = [...pinch(121), up(1, 0, 0, 120)]
  assert.deepEqual(effectsOf([...pinched, moveAt(2, 300, 0, 200), up(2, 300, 0, 220)]).slice(-2), [END, { kind: "pinchFling", around: { x: 60.5, y: 0 }, rate }])
  assert.deepEqual(lastEffect([...pinched, up(2, 121, 0, 221)]), END)
})

test("a pinch slower than 0.0005 per ms, or held 50 ms still before its fingers come up, is let go where it stands", () => {
  assert.deepEqual(lastEffect([...pinch(116), up(1, 0, 0, 120), up(2, 116, 0, 130)]), { kind: "pinchFling", around: { x: 58, y: 0 }, rate: Math.log(116 / 110) / 100 })
  assert.deepEqual(lastEffect([...pinch(115), up(1, 0, 0, 120), up(2, 115, 0, 130)]), END)
  assert.equal(lastEffect([...pinch(121), up(1, 0, 0, 160), up(2, 121, 0, 170)])?.kind, "pinchFling")
  assert.deepEqual(lastEffect([...pinch(121), up(1, 0, 0, 161), up(2, 121, 0, 170)]), END)
})

test("a pinch exactly at the slowest rate still prolongs the zoom", () => {
  const rate = Math.log(121 / 110) / 100
  const settings = { ...WAITING, fling: { ...(WAITING.fling ?? assert.fail("inertia on")), minRate: rate } }
  assert.deepEqual(lastEffect([...pinch(121), up(1, 0, 0, 120), up(2, 121, 0, 130)], settings), { kind: "pinchFling", around: { x: 60.5, y: 0 }, rate })
})

test("a pinch whose last finger rests more than 50 ms after the first one came up is let go where it stands", () => {
  const thrown = { kind: "pinchFling", around: { x: 60.5, y: 0 }, rate: Math.log(121 / 110) / 100 }
  assert.deepEqual(lastEffect([...pinch(121), up(1, 0, 0, 120), up(2, 121, 0, 170)]), thrown)
  assert.deepEqual(lastEffect([...pinch(121), up(1, 0, 0, 120), up(2, 121, 0, 171)]), END)
  assert.deepEqual(lastEffect([...pinch(121), up(1, 0, 0, 120), moveAt(2, 122, 0, 160), up(2, 122, 0, 210)]), thrown)
})

test("a pinch shorter than 100 ms is measured from where its fingers left their slop, not from their press", () => {
  const short = [down(1, "touch", 0, 0, 0), down(2, "touch", 100, 0, 0), moveAt(2, 110, 0, 10), moveAt(2, 121, 0, 40), up(1, 0, 0, 45), up(2, 121, 0, 50)]
  assert.deepEqual(lastEffect(short), { kind: "pinchFling", around: { x: 60.5, y: 0 }, rate: Math.log(121 / 110) / 30 })
})

test("a quick pinch prolongs the zoom at 0.004 per ms at most, either way", () => {
  const rateOf = (spread: number) => {
    const effect = lastEffect([...pinch(spread), up(2, spread, 0, 115), up(1, 0, 0, 120)])
    return effect?.kind === "pinchFling" ? effect.rate : null
  }
  assert.equal(rateOf(300), 0.004)
  assert.equal(rateOf(30), -0.004)
})

test("a pinch from or onto fingers at the same point throws nothing", () => {
  const through = (first: number, last: number) => [
    down(1, "touch", 0, 0, 0),
    down(2, "touch", 100, 0, 0),
    moveAt(2, 50, 0, 10),
    moveAt(2, first, 0, 200),
    moveAt(2, last, 0, 250),
    up(1, 0, 0, 255),
    up(2, last, 0, 260),
  ]
  assert.deepEqual(lastEffect(through(0, 30)), END)
  assert.deepEqual(lastEffect(through(30, 0)), END)
})

test("the last finger of a pinch lifted more than 100 ms after the others is flung by its own drag since", () => {
  const dragged = [...pinch(121), up(1, 0, 0, 120), moveAt(2, 121, 30, 200), moveAt(2, 121, 80, 250), up(2, 121, 80, 255)]
  assert.deepEqual(lastEffect(dragged), fling(0, 1))
})

test("with inertia off, or motion reduced by the system, nothing is flung", () => {
  const off = gestureSettings({ tapWaitMs: 300, oneFingerPxPerDoubling: 128, inertia: false }, "full")
  const reduced = gestureSettings({ tapWaitMs: 300, oneFingerPxPerDoubling: 128, inertia: true }, "reduced")
  for (const settings of [off, reduced]) {
    assert.deepEqual(lastEffect([...RACED, up(1, 105, 210, 260)], settings), END)
    assert.deepEqual(lastEffect([...pinch(121), up(1, 0, 0, 120), up(2, 121, 0, 130)], settings), END)
  }
})

test("a press that stops a glide neither taps, waits nor starts a double tap, but drags and pinches", () => {
  for (const pointer of ["touch", "mouse"]) {
    const stopped = run([stopping(1, pointer, 10, 10, 0), up(1, 10, 10, 50, "PA1")])
    assert.deepEqual([stopped.effects, stopped.waits, deadline(stopped.state)], [[], [], null])
    assert.deepEqual(run([down(2, pointer, 10, 10, 100), up(2, 10, 10, 150, "PA2"), tick(1000)], WAITING, stopped.state).effects, [tap({ x: 10, y: 10 }, pointer === "mouse" ? "mouse" : "touch", "PA2")])
  }
  const held = run([stopping(1, "touch", 0, 0, 0), moveAt(1, 0, 7, 10)])
  assert.ok(pressing(held.state))
  assert.deepEqual(run([up(2, 0, 7, 20)], WAITING, held.state).state, held.state)
  assert.deepEqual(run([moveAt(2, 0, 30, 15)], WAITING, held.state).effects, [{ kind: "hover" }])
  assert.deepEqual(run([moveAt(1, 0, 8, 20)], WAITING, held.state).effects, [START, { kind: "pan", from: { x: 0, y: 7 }, to: { x: 0, y: 8 }, factor: 1 }])
  const pinched = run([down(2, "touch", 100, 0, 20), moveAt(2, 120, 0, 30)], WAITING, held.state)
  assert.deepEqual(pinched.effects, [START, { kind: "pan", from: { x: 50, y: 3.5 }, to: { x: 60, y: 3.5 }, factor: Math.hypot(120, 7) / Math.hypot(100, 7) }])
})
