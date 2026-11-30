import type { Config } from "../config/config.ts"
import type { DeputyId } from "../data/assembly.ts"
import type { CardPolicy } from "../forms/form.ts"
import type { Anchor, Point } from "./placement.ts"
import { calmDelay, extend, type Trail } from "./trail.ts"

export type PreviewOptions = Config["preview"]

export type Geometry = {
  anchor: Anchor
  dots: () => readonly Point[]
  dotRadius: number
  card: CardPolicy
}

export type Hit = { id: DeputyId; geometry: Geometry }

export type Via = "hover" | "tap"

export type Card = { id: DeputyId; geometry: Geometry | null; visible: boolean; via: Via }

export type PreviewState = { target: DeputyId | null; card: Card | null }

export function cardShown(card: Card | null, selected: DeputyId | null): card is Card & { geometry: Geometry } {
  return card !== null && card.visible && card.geometry !== null && card.id !== selected
}

export type PreviewStore = {
  hover: (at: Point, hit: Hit | null) => void
  leave: () => void
  show: (id: DeputyId, geometry: Geometry | null) => void
  halo: (target: DeputyId | null) => void
  gesture: (active: boolean) => void
  pause: (ms: number) => void
  dismiss: () => void
  configure: (options: PreviewOptions) => void
  subscribe: (listener: () => void) => () => void
  get: () => PreviewState
}

const GESTURE_TAIL_MS = 150
const FOLLOW_SPEED_FACTOR = 2

export function createPreviewStore(initial: PreviewOptions, now: () => number = () => performance.now()): PreviewStore {
  let options = initial
  let state: PreviewState = { target: null, card: null }
  let timer: ReturnType<typeof setTimeout> | undefined
  let dismissed: DeputyId | null = null
  let pausedUntil = 0
  let gestureActive = false
  let pointer: Trail | null = null
  const listeners = new Set<() => void>()

  const set = (next: PreviewState) => {
    state = next
    for (const listener of listeners) listener()
  }

  const hide = () => {
    clearTimeout(timer)
    set({ target: state.target, card: state.card && { ...state.card, visible: false } })
  }

  const showLater = ({ id, geometry }: Hit, delay: number) => {
    clearTimeout(timer)
    timer = setTimeout(() => set({ target: id, card: { id, geometry, visible: true, via: "hover" } }), delay)
  }

  const blocked = () => gestureActive || now() < pausedUntil || (state.card?.visible === true && state.card.via === "tap")

  const pauseFor = (ms: number) => {
    pausedUntil = Math.max(pausedUntil, now() + ms)
  }

  const hideAll = () => {
    clearTimeout(timer)
    dismissed = null
    set({ target: null, card: state.card && { ...state.card, visible: false } })
  }

  const calm = ({ moves }: Trail, factor: number, t: number) =>
    calmDelay(moves, t, options.speedWindowMs, (options.openSpeedPxPerS * factor * options.speedWindowMs) / 1000)

  const openDelay = (trail: Trail, t: number) => Math.max(calm(trail, 1, t), trail.since + options.speedWindowMs - t)

  const release = () => {
    if (state.target === null) return
    clearTimeout(timer)
    set({ target: null, card: state.card })
    if (state.card?.visible) timer = setTimeout(hide, options.holdMs)
  }

  const follow = (hit: Hit, trail: Trail, t: number) => {
    const { id } = hit
    const shown = state.card?.visible === true ? state.card : null
    if (shown?.id === id) {
      if (state.target === id) return
      clearTimeout(timer)
      set({ target: id, card: shown })
      return
    }
    if ((shown ? calm(trail, FOLLOW_SPEED_FACTOR, t) : openDelay(trail, t)) <= 0) {
      clearTimeout(timer)
      set({ target: id, card: { ...hit, visible: true, via: "hover" } })
      return
    }
    if (shown || state.target !== id) set({ target: id, card: state.card && { ...state.card, visible: false } })
    showLater(hit, openDelay(trail, t))
  }

  return {
    hover(at, hit) {
      const t = now()
      const trail = extend(pointer, at, t, options.speedWindowMs)
      pointer = trail
      if (blocked()) return
      if (hit !== null && hit.id === dismissed) return
      dismissed = null
      if (hit === null) release()
      else follow(hit, trail, t)
    },
    leave() {
      pointer = null
      if (blocked()) return
      dismissed = null
      release()
    },
    show(id, geometry) {
      clearTimeout(timer)
      dismissed = null
      set({ target: id, card: { id, geometry, visible: true, via: "tap" } })
    },
    halo(target) {
      clearTimeout(timer)
      dismissed = null
      set({ target, card: state.card && { ...state.card, visible: false } })
    },
    gesture(active) {
      gestureActive = active
      if (active) hideAll()
      else pauseFor(GESTURE_TAIL_MS)
    },
    pause(ms) {
      pauseFor(ms)
      hideAll()
    },
    dismiss() {
      if (!state.card?.visible) return
      dismissed = state.card.id
      hide()
    },
    configure(next) {
      options = next
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    get: () => state,
  }
}
