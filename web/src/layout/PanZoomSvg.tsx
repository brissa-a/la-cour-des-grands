import { useEffect, useLayoutEffect, useRef, type PointerEvent, type ReactNode, type RefObject } from "react"
import type { Config } from "../config/config.ts"
import { useConfig } from "../config/useConfig.ts"
import type { Screen } from "../forms/form.ts"
import type { Point } from "../preview/placement.ts"
import { AT_REST, deadline, instant, pressing, readPointer, step, waitingTap, type GestureEffect, type GestureInput, type GestureSettings, type GestureState, type PointerKind } from "./gestures.ts"
import { glideAt, glideEnds, readWheel, retarget, type Glide, type WheelKind } from "./wheelZoom.ts"
import { placePopups } from "./placePopups.ts"
import { carriedStyle, clamp, doubleTapZoom, followingRoom, nudged, scaleRange, slid, STEP_MS, WHOLE_VIEW, ZOOM_STEP, zoomedAround, zoomedIn, type ZoomRoom, type ZoomView } from "./zoom.ts"

const WHEEL_END_MS = 150

// As on Google Maps, a second finger tap counts 40 px away at most; the finger's slop is Android's. 500 ms is the default double-click time of macOS and Windows.
function gestureSettings({ tapWaitMs, oneFingerPxPerDoubling }: Config["zoom"]): GestureSettings {
  return {
    slopPx: { mouse: 4, finger: 8 },
    mouse: { doubleClickMs: 500, nearPx: 4 },
    finger: { waits: true, waitMs: tapWaitMs, nearPx: 40, pxPerDoubling: oneFingerPxPerDoubling },
  }
}

// `targetAt` names what is under a pointer, null for nothing: a tap goes to it, and a mouse double-click on it does not zoom.
// `onWaiting` names what a finger tap waiting to go off was lifted on, null once it is gone.
export type GestureHandlers<T> = {
  readonly onHover: (e: PointerEvent) => void
  readonly onLeave: () => void
  readonly onGesture: (active: boolean) => void
  readonly targetAt: (client: Point) => T | null
  readonly onTap: (target: T | null, pointer: PointerKind) => void
  readonly onWaiting: (target: T | null) => void
}

// `slide` moves the zoomed view by as many screen pixels, past the edges of its room.
export type ZoomControl = { readonly by: (logFactor: number, client: Point) => void; readonly whole: (client: Point) => void; readonly slide: (by: Point) => void }

// `carried` is laid out over the svg, in the stage's pixels, and zooms with the figure; its texts are drawn at `textScale`.
export type ZoomInput = {
  readonly screen: Screen
  readonly room: ZoomRoom | null
  readonly carried: RefObject<HTMLElement | null>
  readonly textScale: number
  readonly control: RefObject<ZoomControl | null>
  readonly onZoomed: (zoomedIn: boolean) => void
}

type Props<T> = GestureHandlers<T> & { viewBox: string; svgRef: RefObject<SVGSVGElement | null>; zoom: ZoomInput; children: ReactNode }

export function PanZoomSvg<T>({ viewBox, svgRef, zoom: { screen, room, carried, textScale, control, onZoomed }, children, onHover, onLeave, onGesture, targetAt, onTap, onWaiting }: Props<T>) {
  const groupRef = useRef<SVGGElement>(null)
  const view = useRef<ZoomView>(WHOLE_VIEW)
  const shownZoomedIn = useRef(false)
  const glide = useRef<Glide | null>(null)
  const gesture = useRef<GestureState<T | null>>(AT_REST)
  const due = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const zoom = useConfig(config => config.zoom)
  const latest = useRef({ onGesture, onZoomed, onTap, onWaiting, zoom, textScale, bounds: { screen, room } })
  latest.current = { onGesture, onZoomed, onTap, onWaiting, zoom, textScale, bounds: { screen, room } }
  const roomShown = useRef<ZoomRoom | null>(null)

  const toSvg = (client: Point): Point => {
    const matrix = svgRef.current?.getScreenCTM()?.inverse()
    const point = new DOMPoint(client.x, client.y).matrixTransform(matrix)
    return { x: point.x, y: point.y }
  }

  const carry = () => {
    const element = carried.current
    const svg = svgRef.current
    const toScreen = svg?.getScreenCTM()
    if (!element || !svg || !toScreen) return
    const box = svg.getBoundingClientRect()
    const { transform, unzoom } = carriedStyle(view.current, toScreen, { x: box.left, y: box.top }, latest.current.textScale)
    element.style.transform = transform
    element.style.setProperty("--unzoom", String(unzoom))
    placePopups(element)
  }

  const apply = () => {
    const { x, y, scale } = view.current
    groupRef.current?.setAttribute("transform", `translate(${x} ${y}) scale(${scale})`)
    svgRef.current?.classList.toggle("whole", view.current === WHOLE_VIEW)
    carry()
    const now = zoomedIn(view.current)
    if (now === shownZoomedIn.current) return
    shownZoomedIn.current = now
    latest.current.onZoomed(now)
  }

  const zoomAround = (center: Point, factor: number) => {
    view.current = zoomedAround(view.current, center, factor, latest.current.bounds)
    apply()
  }

  useLayoutEffect(() => {
    view.current = followingRoom(view.current, roomShown.current, { screen, room })
    roomShown.current = room
    apply()
  }, [screen, room, textScale])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const targets: readonly GlobalEventHandlers[] = carried.current ? [svg, carried.current] : [svg]
    let anchor: Point = { x: 0, y: 0 }
    let pending = 0
    let frame: number | undefined
    let burst: WheelKind | null = null
    let active = false
    let ending: ReturnType<typeof setTimeout> | undefined
    let safariScale: number | null = null
    let safariGestures = false

    const render = () => {
      frame = undefined
      // The frame timestamp can precede the wheel event that started the glide, which would hold its first frame still.
      const now = performance.now()
      const center = toSvg(anchor)
      if (pending) zoomAround(center, Math.exp(pending))
      pending = 0
      const current = glide.current
      if (!current) return
      zoomAround(center, Math.exp(glideAt(current, now)) / view.current.scale)
      if (now < glideEnds(current)) frame = requestAnimationFrame(render)
      else glide.current = null
    }

    const zoomAt = (client: Point) => {
      anchor = client
      frame ??= requestAnimationFrame(render)
    }

    const glideTo = (at: Point, aim: (from: number) => number, ms: number) => {
      const now = performance.now()
      const previous = glide.current
      const from = previous ? glideAt(previous, now) : Math.log(view.current.scale)
      const { least, most } = scaleRange(latest.current.bounds.screen)
      glide.current = retarget(previous, from, clamp(aim(previous?.to ?? from), Math.log(least), Math.log(most)), now, ms)
      zoomAt(at)
    }

    const hold = () => {
      clearTimeout(ending)
      if (active) return
      active = true
      latest.current.onGesture(true)
    }

    const releaseAfter = (ms: number) => {
      clearTimeout(ending)
      ending = setTimeout(() => {
        if (safariScale !== null) return
        active = false
        burst = null
        latest.current.onGesture(false)
      }, ms)
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      // Firefox reports mouse wheels in lines only when deltaMode is read before the deltas.
      const sample = { deltaMode: e.deltaMode, deltaX: e.deltaX, deltaY: e.deltaY, ctrlKey: e.ctrlKey }
      const options = latest.current.zoom
      const wheel = readWheel(sample, burst, options)
      if (!wheel || (wheel.kind === "pinch" && safariGestures)) return
      burst = wheel.kind
      hold()
      const at = { x: e.clientX, y: e.clientY }
      if (wheel.kind === "notch") glideTo(at, to => to + wheel.logFactor, options.wheelAnimationMs)
      else {
        glide.current = null
        pending += wheel.logFactor
        zoomAt(at)
      }
      releaseAfter(wheel.kind === "notch" ? Math.max(WHEEL_END_MS, options.wheelAnimationMs) : WHEEL_END_MS)
    }

    const step = (at: Point, aim: (from: number) => number) => {
      hold()
      glideTo(at, aim, STEP_MS)
      releaseAfter(Math.max(WHEEL_END_MS, STEP_MS))
    }

    control.current = {
      by: (logFactor, client) => step(client, to => to + logFactor),
      whole: client => step(client, () => Math.log(WHOLE_VIEW.scale)),
      slide: by => {
        const next = nudged(view.current, by, svgRef.current?.getScreenCTM()?.a ?? 0)
        if (next === view.current) return
        glide.current = null
        view.current = next
        apply()
      },
    }

    const onGestureStart = (e: GestureEvent) => {
      e.preventDefault()
      safariGestures = true
      if (pressing(gesture.current)) return
      safariScale = e.scale
      glide.current = null
      hold()
    }

    const onGestureChange = (e: GestureEvent) => {
      e.preventDefault()
      if (safariScale === null || pressing(gesture.current) || e.scale <= 0) return
      pending += Math.log(e.scale / safariScale)
      safariScale = e.scale
      zoomAt({ x: e.clientX, y: e.clientY })
    }

    const onGestureEnd = (e: GestureEvent) => {
      e.preventDefault()
      if (safariScale === null) return
      safariScale = null
      releaseAfter(WHEEL_END_MS)
    }

    for (const target of targets) {
      target.addEventListener("wheel", onWheel, { passive: false })
      target.addEventListener("gesturestart", onGestureStart)
      target.addEventListener("gesturechange", onGestureChange)
      target.addEventListener("gestureend", onGestureEnd)
    }
    return () => {
      control.current = null
      clearTimeout(ending)
      clearTimeout(due.current)
      if (frame !== undefined) cancelAnimationFrame(frame)
      for (const target of targets) {
        target.removeEventListener("wheel", onWheel)
        target.removeEventListener("gesturestart", onGestureStart)
        target.removeEventListener("gesturechange", onGestureChange)
        target.removeEventListener("gestureend", onGestureEnd)
      }
    }
  }, [screen])

  const perform = (effect: GestureEffect<T | null>, event: PointerEvent | null) => {
    switch (effect.kind) {
      case "hover":
        if (event) onHover(event)
        return
      case "gesture":
        latest.current.onGesture(effect.active)
        return
      case "tap":
        latest.current.onTap(effect.target, effect.pointer)
        return
      case "doubleTap": {
        const by = doubleTapZoom(effect, latest.current.bounds.screen)
        if (by !== null) control.current?.by(by, effect.at)
        return
      }
      case "twoFingerTap":
        control.current?.by(-ZOOM_STEP, effect.at)
        return
      case "pan": {
        glide.current = null
        const from = toSvg(effect.from)
        const to = toSvg(effect.to)
        view.current = slid(view.current, { x: to.x - from.x, y: to.y - from.y }, latest.current.bounds)
        if (effect.factor === 1) apply()
        else zoomAround(to, effect.factor)
        return
      }
      case "zoom":
        glide.current = null
        zoomAround(toSvg(effect.around), Math.exp(effect.logFactor))
    }
  }

  const run = (input: GestureInput<T | null>, event: PointerEvent | null) => {
    const waited = waitingTap(gesture.current)
    const { state, effects } = step(gesture.current, input, gestureSettings(latest.current.zoom))
    gesture.current = state
    svgRef.current?.classList.toggle("dragging", pressing(state))
    clearTimeout(due.current)
    const until = deadline(state)
    if (until !== null) due.current = setTimeout(() => run({ kind: "tick", time: instant(performance.now()) }, null), until - performance.now())
    for (const effect of effects) perform(effect, event)
    const waiting = waitingTap(state)
    if (waiting !== waited) latest.current.onWaiting(waiting?.target ?? null)
  }
  const running = useRef(run)
  running.current = run

  useEffect(() => {
    const onDownAnywhere = (e: globalThis.PointerEvent) => {
      if (e.target instanceof Node && svgRef.current?.contains(e.target)) return
      running.current({ kind: "outside" }, null)
    }
    document.addEventListener("pointerdown", onDownAnywhere, { capture: true })
    return () => document.removeEventListener("pointerdown", onDownAnywhere, { capture: true })
  }, [])

  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    const input = readPointer(e, targetAt)
    if (!input) return
    if (input.kind === "down") e.currentTarget.setPointerCapture(e.pointerId)
    run(input, e)
  }

  return (
    <svg
      ref={svgRef}
      className="pan-zoom"
      viewBox={viewBox}
      onPointerDown={onPointer}
      onPointerMove={onPointer}
      onPointerUp={onPointer}
      onPointerCancel={onPointer}
      onPointerLeave={onLeave}
      onClick={e => {
        if (e.detail === 0) onTap(targetAt({ x: e.clientX, y: e.clientY }), "mouse")
      }}
    >
      <g ref={groupRef}>{children}</g>
    </svg>
  )
}
