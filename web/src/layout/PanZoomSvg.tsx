import { useEffect, useLayoutEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from "react"
import { useConfig } from "../config/useConfig.ts"
import type { Screen } from "../forms/form.ts"
import type { Point } from "../preview/placement.ts"
import { glideAt, glideEnds, readWheel, retarget, type Glide, type WheelKind } from "./wheelZoom.ts"
import { placePopups } from "./placePopups.ts"
import { carriedStyle, clamp, doubleClickZoom, followingRoom, nudged, scaleRange, slid, STEP_MS, WHOLE_VIEW, zoomedAround, zoomedIn, type ZoomRoom, type ZoomView } from "./zoom.ts"

const DRAG_THRESHOLD_PX = 4
const WHEEL_END_MS = 150

export type PointerHandlers = {
  onHover: (e: PointerEvent) => void
  onLeave: () => void
  onDown: (e: PointerEvent) => void
  onTap: (e: MouseEvent) => void
  onGesture: (active: boolean) => void
  hits: (client: Point) => boolean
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

type Props = PointerHandlers & { viewBox: string; svgRef: RefObject<SVGSVGElement | null>; zoom: ZoomInput; children: ReactNode }

export function PanZoomSvg({ viewBox, svgRef, zoom: { screen, room, carried, textScale, control, onZoomed }, children, onHover, onLeave, onDown, onTap, onGesture, hits }: Props) {
  const groupRef = useRef<SVGGElement>(null)
  const view = useRef<ZoomView>(WHOLE_VIEW)
  const shownZoomedIn = useRef(false)
  const glide = useRef<Glide | null>(null)
  const pointers = useRef(new Map<number, { client: Point; start: Point }>())
  const dragged = useRef(false)
  const zoom = useConfig(config => config.zoom)
  const latest = useRef({ onGesture, onZoomed, zoom, textScale, bounds: { screen, room } })
  latest.current = { onGesture, onZoomed, zoom, textScale, bounds: { screen, room } }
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
      if (pointers.current.size) return
      safariScale = e.scale
      glide.current = null
      hold()
    }

    const onGestureChange = (e: GestureEvent) => {
      e.preventDefault()
      if (safariScale === null || pointers.current.size || e.scale <= 0) return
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
      if (frame !== undefined) cancelAnimationFrame(frame)
      for (const target of targets) {
        target.removeEventListener("wheel", onWheel)
        target.removeEventListener("gesturestart", onGestureStart)
        target.removeEventListener("gesturechange", onGestureChange)
        target.removeEventListener("gestureend", onGestureEnd)
      }
    }
  }, [screen])

  const centroidAndSpread = (): { center: Point; spread: number } => {
    const points = [...pointers.current.values()].map(p => p.client)
    const center = {
      x: points.reduce((s, p) => s + p.x, 0) / points.length,
      y: points.reduce((s, p) => s + p.y, 0) / points.length,
    }
    const [a, b] = points
    const spread = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
    return { center, spread }
  }

  const onPointerMove = (e: PointerEvent) => {
    const pointer = pointers.current.get(e.pointerId)
    if (!pointer) {
      onHover(e)
      return
    }
    const before = centroidAndSpread()
    pointer.client = { x: e.clientX, y: e.clientY }
    const after = centroidAndSpread()
    if (!dragged.current && Math.hypot(e.clientX - pointer.start.x, e.clientY - pointer.start.y) < DRAG_THRESHOLD_PX) return
    if (!dragged.current) onGesture(true)
    dragged.current = true
    glide.current = null
    const from = toSvg(before.center)
    const to = toSvg(after.center)
    view.current = slid(view.current, { x: to.x - from.x, y: to.y - from.y }, latest.current.bounds)
    if (before.spread && after.spread) zoomAround(to, after.spread / before.spread)
    else apply()
  }

  const release = (e: PointerEvent) => {
    if (!pointers.current.delete(e.pointerId) || pointers.current.size) return
    svgRef.current?.classList.remove("dragging")
    if (dragged.current) onGesture(false)
  }

  return (
    <svg
      ref={svgRef}
      className="pan-zoom"
      viewBox={viewBox}
      onPointerDown={e => {
        if (!pointers.current.size) dragged.current = false
        const client = { x: e.clientX, y: e.clientY }
        pointers.current.set(e.pointerId, { client, start: client })
        svgRef.current?.classList.add("dragging")
        onDown(e)
      }}
      onPointerMove={onPointerMove}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={e => {
        release(e)
        onLeave()
      }}
      onClick={e => {
        if (!dragged.current) onTap(e)
      }}
      onDoubleClick={e => {
        const client = { x: e.clientX, y: e.clientY }
        const step = doubleClickZoom(e, screen, hits(client))
        if (step === null) return
        e.preventDefault()
        control.current?.by(step, client)
      }}
    >
      <g ref={groupRef}>{children}</g>
    </svg>
  )
}
