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
  | { readonly kind: "down"; readonly id: PointerId; readonly pointer: PointerKind; readonly at: Point; readonly time: Instant }
  | { readonly kind: "move"; readonly id: PointerId; readonly at: Point; readonly released: boolean }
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
export function readPointer<T>(event: PointerSample, targetAt: (client: Point) => T): GestureInput<T> | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- brand constructor: the browser keeps a pointer's id for as long as it is down
  const id = event.pointerId as PointerId
  const at = { x: event.clientX, y: event.clientY }
  switch (event.type) {
    case "pointerdown":
      if (event.button !== MAIN_BUTTON) return null
      return { kind: "down", id, pointer: FINGERS.get(event.pointerType) ?? "mouse", at, time: instant(event.timeStamp) }
    case "pointermove":
      return { kind: "move", id, at, released: !FINGERS.has(event.pointerType) && event.buttons % 2 === 0 }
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
export type GestureSettings = {
  readonly slopPx: { readonly mouse: number; readonly finger: number }
  readonly mouse: { readonly doubleClickMs: number; readonly nearPx: number }
  readonly finger: { readonly waits: boolean; readonly waitMs: number; readonly nearPx: number; readonly pxPerDoubling: number }
}

// As on Google Maps, a second finger tap counts 40 px away at most; the finger's slop is Android's. 500 ms is the default double-click time of macOS and Windows.
export function gestureSettings({ tapWaitMs, oneFingerPxPerDoubling }: Pick<Config["zoom"], "tapWaitMs" | "oneFingerPxPerDoubling">): GestureSettings {
  return {
    slopPx: { mouse: 4, finger: 8 },
    mouse: { doubleClickMs: 500, nearPx: 4 },
    finger: { waits: true, waitMs: tapWaitMs, nearPx: 40, pxPerDoubling: oneFingerPxPerDoubling },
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
  | { readonly kind: "gesture"; readonly active: boolean }
  | { readonly kind: "hover" }
  | { readonly kind: "waiting"; readonly tap: Tap<T> | null }

type Tracked<K extends PointerKind = PointerKind> = { readonly id: PointerId; readonly pointer: K; readonly start: Point; readonly at: Point }
type Pointers = readonly [Tracked, ...Tracked[]]
type Opening = { readonly at: Point; readonly until: Instant }

export type GestureState<T> =
  | { readonly kind: "idle"; readonly lastClick: Opening | null }
  | { readonly kind: "clicking"; readonly pointer: Tracked<"mouse">; readonly secondClick: boolean }
  | { readonly kind: "touching"; readonly pointer: Tracked<FingerKind>; readonly downAt: Instant }
  | { readonly kind: "waiting"; readonly tap: Tap<T> & { readonly pointer: FingerKind }; readonly until: Instant }
  | { readonly kind: "secondPress"; readonly pointer: Tracked<FingerKind>; readonly anchor: Point }
  | { readonly kind: "oneFingerZoom"; readonly pointer: Tracked<FingerKind>; readonly anchor: Point }
  | { readonly kind: "several"; readonly pointers: Pointers; readonly twoFingerTap: Opening | null }
  | { readonly kind: "moving"; readonly pointers: Pointers }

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
  const pointer = track(down.id, down.pointer, down.at)
  switch (state.kind) {
    case "idle":
      return still(firstPress(down, state.lastClick, settings))
    case "waiting":
      if (down.pointer !== "mouse" && down.time < state.until && distance(down.at, state.tap.at) <= settings.finger.nearPx)
        return still({ kind: "secondPress", pointer: track(down.id, down.pointer, down.at), anchor: down.at })
      return { state: firstPress(down, null, settings), effects: [state.tap] }
    case "touching": {
      const twoFingers = settings.finger.waits && down.pointer !== "mouse"
      const twoFingerTap = twoFingers ? { at: middle(state.pointer.at, down.at), until: instant(state.downAt + settings.finger.waitMs) } : null
      return still({ kind: "several", pointers: [state.pointer, pointer], twoFingerTap })
    }
    case "clicking":
    case "secondPress":
      return still({ kind: "several", pointers: [state.pointer, pointer], twoFingerTap: null })
    case "several":
      return still({ kind: "several", pointers: [...state.pointers, pointer], twoFingerTap: null })
    case "oneFingerZoom":
      return still({ kind: "moving", pointers: [state.pointer, pointer] })
    case "moving":
      return still({ kind: "moving", pointers: [...state.pointers, pointer] })
  }
}

function firstPress<T>(down: Down, lastClick: Opening | null, settings: GestureSettings): GestureState<T> {
  if (down.pointer === "mouse") {
    const secondClick = lastClick !== null && down.time < lastClick.until && distance(down.at, lastClick.at) <= settings.mouse.nearPx
    return { kind: "clicking", pointer: track(down.id, down.pointer, down.at), secondClick }
  }
  return { kind: "touching", pointer: track(down.id, down.pointer, down.at), downAt: down.time }
}

function moved<T>(state: GestureState<T>, move: Move, settings: GestureSettings): Step<T> {
  if (move.released && holds(state, move.id)) return abandoned(state, [HOVER])
  switch (state.kind) {
    case "idle":
    case "waiting":
      return { state, effects: [HOVER] }
    case "clicking":
    case "touching":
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
      return pointers.some(p => leftSlop(p, settings)) ? startMoving(state.pointers, pointers) : still({ ...state, pointers })
    }
    case "moving": {
      const pointers = withMove(state.pointers, move)
      if (!pointers) return { state, effects: [HOVER] }
      return { state: { kind: "moving", pointers }, effects: [panned(state.pointers, pointers)] }
    }
  }
}

function pressMoved<T>(state: Extract<GestureState<T>, { kind: "clicking" | "touching" }>, move: Move, settings: GestureSettings): Step<T> {
  if (state.pointer.id !== move.id) return { state, effects: [HOVER] }
  const moved = pointerMoved(state, move.at)
  return leftSlop(moved.pointer, settings) ? startMoving([state.pointer], [moved.pointer]) : still(moved)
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
      return left ? still({ kind: "moving", pointers: left }) : { state: AT_REST, effects: [END] }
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

function track<K extends PointerKind>(id: PointerId, pointer: K, at: Point): Tracked<K> {
  return { id, pointer, start: at, at }
}

function leftSlop(pointer: Tracked, settings: GestureSettings): boolean {
  const slop = pointer.pointer === "mouse" ? settings.slopPx.mouse : settings.slopPx.finger
  return distance(pointer.at, pointer.start) >= slop
}

function startMoving<T>(before: Pointers, after: Pointers): Step<T> {
  return { state: { kind: "moving", pointers: after }, effects: [START, panned(before, after)] }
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
