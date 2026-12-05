import type { Config } from "../config/config.ts"
import type { Point } from "../preview/placement.ts"

export type PointerKind = "mouse" | "touch" | "pen"
export type FingerKind = Exclude<PointerKind, "mouse">

export type PointerId = number & { readonly __brand: "PointerId" }
export type Instant = number & { readonly __brand: "Instant" }

export function instant(ms: number): Instant {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- brand constructor: event time stamps and performance.now() count milliseconds on the same clock
  return ms as Instant
}

export type GestureInput<T> =
  | { readonly kind: "down"; readonly id: PointerId; readonly pointer: PointerKind; readonly at: Point; readonly time: Instant; readonly stopsGlide: boolean }
  | { readonly kind: "move"; readonly id: PointerId; readonly at: Point; readonly time: Instant; readonly released: boolean }
  | { readonly kind: "up"; readonly id: PointerId; readonly at: Point; readonly time: Instant; readonly target: T; readonly shift: boolean }
  | { readonly kind: "cancel"; readonly id: PointerId }
  | { readonly kind: "tick"; readonly time: Instant }
  | { readonly kind: "outside" }

export type PointerSample = {
  readonly type: string
  readonly pointerId: number
  readonly pointerType: string
  readonly button: number
  readonly buttons: number
  readonly timeStamp: number
  readonly clientX: number
  readonly clientY: number
  readonly shiftKey: boolean
}

const MAIN_BUTTON = 0
const FINGERS: ReadonlyMap<string, FingerKind> = new Map([
  ["touch", "touch"],
  ["pen", "pen"],
])

// A pointer the browser cannot name acts as a mouse: its taps never wait.
// A mouse move with the main button up is `released`: its pointerup was lost, as when Ctrl+click opens the context menu on macOS.
// `stoppedGlide` tells whether this press stopped the figure gliding from a fling.
export function readPointer<T>(event: PointerSample, targetAt: (client: Point) => T, stoppedGlide: boolean): GestureInput<T> | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- brand constructor: the browser keeps a pointer's id for as long as it is down
  const id = event.pointerId as PointerId
  const at = { x: event.clientX, y: event.clientY }
  switch (event.type) {
    case "pointerdown":
      if (event.button !== MAIN_BUTTON) return null
      return { kind: "down", id, pointer: FINGERS.get(event.pointerType) ?? "mouse", at, time: instant(event.timeStamp), stopsGlide: stoppedGlide }
    case "pointermove":
      return { kind: "move", id, at, time: instant(event.timeStamp), released: !FINGERS.has(event.pointerType) && event.buttons % 2 === 0 }
    case "pointerup":
      return { kind: "up", id, at, time: instant(event.timeStamp), target: targetAt(at), shift: event.shiftKey }
    case "pointercancel":
      return { kind: "cancel", id }
    default:
      return null
  }
}

export function readPressAnywhere<N>(figure: { readonly contains: (node: N) => boolean } | null, target: N | null): GestureInput<never> | null {
  return target !== null && figure?.contains(target) === true ? null : { kind: "outside" }
}

// `finger.waits` off, a finger taps at once like a mouse and makes neither double taps nor two-finger taps.
// `fling` off, a released drag or pinch stops dead. Speeds are in pixels per millisecond, rates in natural log of the scale per millisecond.
export type GestureSettings = {
  readonly slopPx: { readonly mouse: number; readonly finger: number }
  readonly mouse: { readonly doubleClickMs: number; readonly nearPx: number }
  readonly finger: { readonly waits: boolean; readonly waitMs: number; readonly nearPx: number; readonly pxPerDoubling: number }
  readonly fling: FlingSettings | null
}

export type FlingSettings = {
  readonly windowMs: number
  readonly stillMs: number
  readonly minSpeed: number
  readonly maxSpeed: number
  readonly minRate: number
  readonly maxRate: number
}

export type Motion = "full" | "reduced"

// As on Google Maps, a second finger tap counts 40 px away at most; the finger's slop is Android's. 500 ms is the default double-click time of macOS and Windows.
// A fling measures the last 100 ms of moves, and a pointer held 50 ms still before its release throws nothing, as in Leaflet.
export function gestureSettings(
  { tapWaitMs, oneFingerPxPerDoubling, inertia }: Pick<Config["zoom"], "tapWaitMs" | "oneFingerPxPerDoubling" | "inertia">,
  motion: Motion,
): GestureSettings {
  return {
    slopPx: { mouse: 4, finger: 8 },
    mouse: { doubleClickMs: 500, nearPx: 4 },
    finger: { waits: true, waitMs: tapWaitMs, nearPx: 40, pxPerDoubling: oneFingerPxPerDoubling },
    fling: inertia && motion === "full" ? { windowMs: 100, stillMs: 50, minSpeed: 0.3, maxSpeed: 4, minRate: 0.0005, maxRate: 0.004 } : null,
  }
}

export type Tap<T> = { readonly kind: "tap"; readonly at: Point; readonly pointer: PointerKind; readonly target: T }
export type DoubleTap<T> = { readonly kind: "doubleTap"; readonly at: Point; readonly pointer: PointerKind; readonly target: T; readonly shift: boolean }

export type GestureEffect<T> =
  | Tap<T>
  | DoubleTap<T>
  | { readonly kind: "twoFingerTap"; readonly at: Point }
  | { readonly kind: "pan"; readonly from: Point; readonly to: Point; readonly factor: number }
  | { readonly kind: "zoom"; readonly around: Point; readonly logFactor: number }
  | Fling
  | PinchFling
  | { readonly kind: "gesture"; readonly active: boolean }
  | { readonly kind: "hover" }
  | { readonly kind: "waiting"; readonly tap: Tap<T> | null }

// A drag's velocity in pixels per millisecond; a pinch's `rate` in natural log of the scale per millisecond.
export type Fling = { readonly kind: "fling"; readonly velocity: Point }
export type PinchFling = { readonly kind: "pinchFling"; readonly around: Point; readonly rate: number }

type Tracked<K extends PointerKind = PointerKind> = { readonly id: PointerId; readonly pointer: K; readonly start: Point; readonly since: Instant; readonly at: Point }
type Pointers = readonly [Tracked, ...Tracked[]]
type Opening = { readonly at: Point; readonly until: Instant }
type Sample = { readonly time: Instant; readonly centre: Point; readonly spread: number }
// The moves of the same pointers in the fling's window, the latest first; a single pointer's begin with its press.
type Trail = readonly [Sample, ...Sample[]]
// The pinch's fling when one of its fingers came up, thrown if the last one follows before `until`.
type Lifted = { readonly until: Instant; readonly fling: PinchFling | null }

export type GestureState<T> =
  | { readonly kind: "idle"; readonly lastClick: Opening | null }
  | { readonly kind: "clicking"; readonly pointer: Tracked<"mouse">; readonly secondClick: boolean }
  | { readonly kind: "touching"; readonly pointer: Tracked<FingerKind> }
  | { readonly kind: "waiting"; readonly tap: Tap<T> & { readonly pointer: FingerKind }; readonly until: Instant }
  | { readonly kind: "secondPress"; readonly pointer: Tracked<FingerKind>; readonly anchor: Point }
  | { readonly kind: "oneFingerZoom"; readonly pointer: Tracked<FingerKind>; readonly anchor: Point }
  | { readonly kind: "halting"; readonly pointer: Tracked }
  | { readonly kind: "several"; readonly pointers: Pointers; readonly twoFingerTap: Opening | null }
  | { readonly kind: "moving"; readonly pointers: Pointers; readonly trail: Trail; readonly lifted: Lifted | null }

export type Step<T> = { readonly state: GestureState<T>; readonly effects: readonly GestureEffect<T>[] }

export const AT_REST: GestureState<never> = { kind: "idle", lastClick: null }

const START: GestureEffect<never> = { kind: "gesture", active: true }
const END: GestureEffect<never> = { kind: "gesture", active: false }
const HOVER: GestureEffect<never> = { kind: "hover" }

// A `waiting` effect follows the others whenever the finger tap waiting to go off changes.
export function step<T>(state: GestureState<T>, input: GestureInput<T>, settings: GestureSettings): Step<T> {
  const next = stepped(state, input, settings)
  const waiting = waitingTap(next.state)
  if (waiting === waitingTap(state)) return next
  return { state: next.state, effects: [...next.effects, { kind: "waiting", tap: waiting }] }
}

function stepped<T>(state: GestureState<T>, input: GestureInput<T>, settings: GestureSettings): Step<T> {
  switch (input.kind) {
    case "down":
      return pressed(state, input, settings)
    case "move":
      return moved(state, input, settings)
    case "up":
      return lifted(state, input, settings)
    case "cancel":
      return holds(state, input.id) ? abandoned(state, []) : still(state)
    case "tick":
      if (state.kind !== "waiting" || input.time < state.until) return still(state)
      return { state: AT_REST, effects: [state.tap] }
    case "outside":
      if (state.kind === "waiting") return { state: AT_REST, effects: [state.tap] }
      return state.kind === "idle" ? still(AT_REST) : still(state)
  }
}

export function deadline<T>(state: GestureState<T>): Instant | null {
  return state.kind === "waiting" ? state.until : null
}

function waitingTap<T>(state: GestureState<T>): Tap<T> | null {
  return state.kind === "waiting" ? state.tap : null
}

export function pressing<T>(state: GestureState<T>): boolean {
  return tracked(state).length > 0
}

type Down = Extract<GestureInput<unknown>, { kind: "down" }>
type Move = Extract<GestureInput<unknown>, { kind: "move" }>
type Up<T> = Extract<GestureInput<T>, { kind: "up" }>

function pressed<T>(state: GestureState<T>, down: Down, settings: GestureSettings): Step<T> {
  const pointer = track(down)
  switch (state.kind) {
    case "idle":
      // As on Google Maps, a press that stops a glide is no tap.
      return still(down.stopsGlide ? { kind: "halting", pointer } : firstPress(down, state.lastClick, settings))
    case "waiting":
      if (down.pointer !== "mouse" && down.time < state.until && distance(down.at, state.tap.at) <= settings.finger.nearPx)
        return still({ kind: "secondPress", pointer: track({ ...down, pointer: down.pointer }), anchor: down.at })
      return { state: firstPress(down, null, settings), effects: [state.tap] }
    case "touching": {
      const twoFingers = settings.finger.waits && down.pointer !== "mouse"
      const twoFingerTap = twoFingers ? { at: middle(state.pointer.at, down.at), until: instant(state.pointer.since + settings.finger.waitMs) } : null
      return still({ kind: "several", pointers: [state.pointer, pointer], twoFingerTap })
    }
    case "clicking":
    case "secondPress":
    case "halting":
      return still({ kind: "several", pointers: [state.pointer, pointer], twoFingerTap: null })
    case "several":
      return still({ kind: "several", pointers: [...state.pointers, pointer], twoFingerTap: null })
    case "oneFingerZoom":
      return still(moving([state.pointer, pointer], down.time))
    case "moving":
      return still(moving([...state.pointers, pointer], down.time))
  }
}

function firstPress<T>(down: Down, lastClick: Opening | null, settings: GestureSettings): GestureState<T> {
  if (down.pointer === "mouse") {
    const secondClick = lastClick !== null && down.time < lastClick.until && distance(down.at, lastClick.at) <= settings.mouse.nearPx
    return { kind: "clicking", pointer: track({ ...down, pointer: down.pointer }), secondClick }
  }
  return { kind: "touching", pointer: track({ ...down, pointer: down.pointer }) }
}

function moved<T>(state: GestureState<T>, move: Move, settings: GestureSettings): Step<T> {
  if (move.released && holds(state, move.id)) return abandoned(state, [HOVER])
  switch (state.kind) {
    case "idle":
    case "waiting":
      return { state, effects: [HOVER] }
    case "clicking":
    case "touching":
    case "halting":
      return pressMoved(state, move, settings)
    case "secondPress": {
      if (state.pointer.id !== move.id) return { state, effects: [HOVER] }
      const moved = pointerMoved(state, move.at)
      if (!leftSlop(moved.pointer, settings)) return still(moved)
      return { state: { ...moved, kind: "oneFingerZoom" }, effects: [START, zoomed(state, moved.pointer, settings)] }
    }
    case "oneFingerZoom": {
      if (state.pointer.id !== move.id) return { state, effects: [HOVER] }
      const moved = pointerMoved(state, move.at)
      return { state: moved, effects: [zoomed(state, moved.pointer, settings)] }
    }
    case "several": {
      const pointers = withMove(state.pointers, move)
      if (!pointers) return { state, effects: [HOVER] }
      return pointers.some(p => leftSlop(p, settings)) ? startMoving(state.pointers, pointers, move.time, settings) : still({ ...state, pointers })
    }
    case "moving": {
      const pointers = withMove(state.pointers, move)
      if (!pointers) return { state, effects: [HOVER] }
      const trail = followed(state.trail, sampled(pointers, move.time), settings)
      return { state: { ...state, pointers, trail }, effects: [panned(state.pointers, pointers)] }
    }
  }
}

function pressMoved<T>(state: Extract<GestureState<T>, { kind: "clicking" | "touching" | "halting" }>, move: Move, settings: GestureSettings): Step<T> {
  if (state.pointer.id !== move.id) return { state, effects: [HOVER] }
  const moved = pointerMoved(state, move.at)
  return leftSlop(moved.pointer, settings) ? startMoving([state.pointer], [moved.pointer], move.time, settings) : still(moved)
}

function pointerMoved<S extends { readonly pointer: Tracked }>(state: S, at: Point): S {
  return { ...state, pointer: { ...state.pointer, at } }
}

function lifted<T>(state: GestureState<T>, up: Up<T>, settings: GestureSettings): Step<T> {
  switch (state.kind) {
    case "idle":
    case "waiting":
      return still(state)
    case "clicking": {
      if (state.pointer.id !== up.id) return still(state)
      const tap: Tap<T> = { kind: "tap", at: up.at, pointer: "mouse", target: up.target }
      if (state.secondClick) return { state: AT_REST, effects: [tap, { kind: "doubleTap", at: up.at, pointer: "mouse", target: up.target, shift: up.shift }] }
      return { state: { kind: "idle", lastClick: { at: up.at, until: instant(up.time + settings.mouse.doubleClickMs) } }, effects: [tap] }
    }
    case "touching": {
      if (state.pointer.id !== up.id) return still(state)
      const tap: Tap<T> & { readonly pointer: FingerKind } = { kind: "tap", at: up.at, pointer: state.pointer.pointer, target: up.target }
      if (!settings.finger.waits) return { state: AT_REST, effects: [tap] }
      return still({ kind: "waiting", tap, until: instant(up.time + settings.finger.waitMs) })
    }
    case "secondPress":
      if (state.pointer.id !== up.id) return still(state)
      return { state: AT_REST, effects: [{ kind: "doubleTap", at: up.at, pointer: state.pointer.pointer, target: up.target, shift: up.shift }] }
    case "halting":
      return still(state.pointer.id === up.id ? AT_REST : state)
    case "oneFingerZoom":
      if (state.pointer.id !== up.id) return still(state)
      return { state: AT_REST, effects: [END] }
    case "several": {
      const left = withoutPointer(state.pointers, up.id)
      if (left === "untracked") return still(state)
      if (left) return still({ ...state, pointers: left })
      const { twoFingerTap } = state
      return { state: AT_REST, effects: twoFingerTap && up.time < twoFingerTap.until ? [{ kind: "twoFingerTap", at: twoFingerTap.at }] : [] }
    }
    case "moving": {
      const left = withoutPointer(state.pointers, up.id)
      if (left === "untracked") return still(state)
      const { fling } = settings
      if (left) {
        const lifted = fling && { until: instant(up.time + fling.windowMs), fling: stood(state.trail, up.time, fling) ? null : pinchFling(state.trail, fling) }
        return still({ ...moving(left, up.time), lifted })
      }
      return { state: AT_REST, effects: fling ? [END, ...flung(state, up.time, fling)] : [END] }
    }
  }
}

function tracked<T>(state: GestureState<T>): readonly Tracked[] {
  switch (state.kind) {
    case "idle":
    case "waiting":
      return []
    case "clicking":
    case "touching":
    case "secondPress":
    case "oneFingerZoom":
    case "halting":
      return [state.pointer]
    case "several":
    case "moving":
      return state.pointers
  }
}

function holds<T>(state: GestureState<T>, id: PointerId): boolean {
  return tracked(state).some(p => p.id === id)
}

function abandoned<T>(state: GestureState<T>, then: readonly GestureEffect<T>[]): Step<T> {
  return { state: AT_REST, effects: active(state) ? [END, ...then] : then }
}

function active<T>(state: GestureState<T>): boolean {
  return state.kind === "oneFingerZoom" || state.kind === "moving"
}

function still<T>(state: GestureState<T>): Step<T> {
  return { state, effects: [] }
}

function track<K extends PointerKind>({ id, pointer, at, time }: { readonly id: PointerId; readonly pointer: K; readonly at: Point; readonly time: Instant }): Tracked<K> {
  return { id, pointer, start: at, since: time, at }
}

function leftSlop(pointer: Tracked, settings: GestureSettings): boolean {
  const slop = pointer.pointer === "mouse" ? settings.slopPx.mouse : settings.slopPx.finger
  return distance(pointer.at, pointer.start) >= slop
}

function startMoving<T>(before: Pointers, after: Pointers, time: Instant, settings: GestureSettings): Step<T> {
  const begun = moving(after, time)
  const [first, ...others] = before
  const trail = others.length > 0 ? begun.trail : followed([{ time: first.since, centre: first.start, spread: 0 }], begun.trail[0], settings)
  return { state: { ...begun, trail }, effects: [START, panned(before, after)] }
}

type Moving = Extract<GestureState<never>, { kind: "moving" }>

function moving(pointers: Pointers, time: Instant): Moving {
  return { kind: "moving", pointers, trail: [sampled(pointers, time)], lifted: null }
}

function sampled(pointers: Pointers, time: Instant): Sample {
  return { time, centre: centre(pointers), spread: spread(pointers) }
}

function followed(trail: Trail, next: Sample, settings: GestureSettings): Trail {
  const windowMs = settings.fling?.windowMs ?? 0
  return [next, ...trail.filter(sample => sample.time >= next.time - windowMs)]
}

// After a pinch's first lift, the trail starts again at that lift: the last finger must follow it, or move, within `stillMs`.
function flung(state: Moving, time: Instant, settings: FlingSettings): readonly GestureEffect<never>[] {
  const { lifted, trail } = state
  if (stood(trail, time, settings)) return []
  const fling = lifted && time <= lifted.until ? lifted.fling : panFling(trail, settings)
  return fling ? [fling] : []
}

function stood(trail: Trail, time: Instant, settings: FlingSettings): boolean {
  return time - trail[0].time > settings.stillMs
}

// The oldest and the latest sample, unless the pointers moved at a single instant.
function recent(trail: Trail): { readonly first: Sample; readonly last: Sample; readonly span: number } | null {
  const [last] = trail
  const first = trail.at(-1) ?? last
  const span = last.time - first.time
  return span > 0 ? { first, last, span } : null
}

function panFling(trail: Trail, settings: FlingSettings): Fling | null {
  const moves = recent(trail)
  if (!moves) return null
  const { first, last, span } = moves
  const velocity = { x: (last.centre.x - first.centre.x) / span, y: (last.centre.y - first.centre.y) / span }
  const speed = Math.hypot(velocity.x, velocity.y)
  if (speed < settings.minSpeed) return null
  const kept = Math.min(1, settings.maxSpeed / speed)
  return { kind: "fling", velocity: { x: velocity.x * kept, y: velocity.y * kept } }
}

function pinchFling(trail: Trail, settings: FlingSettings): PinchFling | null {
  const moves = recent(trail)
  if (!moves || moves.first.spread <= 0 || moves.last.spread <= 0) return null
  const { first, last, span } = moves
  const rate = Math.log(last.spread / first.spread) / span
  if (Math.abs(rate) < settings.minRate) return null
  return { kind: "pinchFling", around: last.centre, rate: Math.min(settings.maxRate, Math.max(-settings.maxRate, rate)) }
}

function withMove(pointers: Pointers, move: Move): Pointers | null {
  if (!pointers.some(p => p.id === move.id)) return null
  const moveIt = (p: Tracked): Tracked => (p.id === move.id ? { ...p, at: move.at } : p)
  const [first, ...rest] = pointers
  return [moveIt(first), ...rest.map(moveIt)]
}

function withoutPointer(pointers: Pointers, id: PointerId): Pointers | null | "untracked" {
  if (!pointers.some(p => p.id === id)) return "untracked"
  const [first, ...rest] = pointers.filter(p => p.id !== id)
  return first ? [first, ...rest] : null
}

// As before the machine: the centre of all the pointers moves the view, the spread of the first two scales it.
function panned(before: Pointers, after: Pointers): GestureEffect<never> {
  const from = spread(before)
  const to = spread(after)
  return { kind: "pan", from: centre(before), to: centre(after), factor: from > 0 && to > 0 ? to / from : 1 }
}

function zoomed(state: { readonly pointer: Tracked; readonly anchor: Point }, pointer: Tracked, settings: GestureSettings): GestureEffect<never> {
  return { kind: "zoom", around: state.anchor, logFactor: ((pointer.at.y - state.pointer.at.y) / settings.finger.pxPerDoubling) * Math.LN2 }
}

function centre(pointers: Pointers): Point {
  return {
    x: pointers.reduce((sum, p) => sum + p.at.x, 0) / pointers.length,
    y: pointers.reduce((sum, p) => sum + p.at.y, 0) / pointers.length,
  }
}

function spread([first, second]: Pointers): number {
  return second ? distance(first.at, second.at) : 0
}

function middle(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}
