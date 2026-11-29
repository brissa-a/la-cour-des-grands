import { useCallback, useLayoutEffect, useState, type RefObject } from "react"
import type { Frame, Framing, Screen } from "../forms/form.ts"
import type { Rect } from "../preview/placement.ts"
import { bleedBelow, freeArea, type Clearance } from "./freeArea.ts"

// `boxed`: the figure is drawn in a box of the stage laid out beside its legend, unknown until that block is fitted.
export type FigureArea = { readonly kind: "free"; readonly clearance: Clearance } | { readonly kind: "boxed"; readonly box: Rect | null }

const UNMEASURED: Framing = { kind: "unmeasured" }
const CRAMPED: Framing = { kind: "cramped" }

// Measured after every render too, before paint, so an overlay that changes with the data (the vote header) refits the
// scene in the same frame as the data, instead of a frame later when the resize observer reports it.
export function useStageFrame(svgRef: RefObject<SVGSVGElement | null>, screen: Screen, figure: FigureArea): Framing {
  const [framing, setFraming] = useState(UNMEASURED)
  const [svg, setSvg] = useState<SVGSVGElement | null>(null)

  const measure = useCallback(() => {
    const current = svgRef.current
    setSvg(current)
    if (!current) return
    const next = framingOf(current, screen, figure)
    setFraming(previous => (sameFraming(previous, next) ? previous : next))
  }, [svgRef, screen, figure])

  useLayoutEffect(measure)

  useLayoutEffect(() => {
    if (!svg) return
    const observer = new ResizeObserver(measure)
    for (const element of [svg, ...overlays(), ...covers()]) observer.observe(element)
    return () => observer.disconnect()
  }, [svg, measure])

  return framing
}

function overlays(): Element[] {
  return [...document.querySelectorAll("[data-overlay]")]
}

function covers(): Element[] {
  return [...document.querySelectorAll("[data-cover]")]
}

function framingOf(svg: SVGSVGElement, screen: Screen, figure: FigureArea): Framing {
  const stage = svg.getBoundingClientRect()
  const area = figure.kind === "free" ? freeArea(stage, overlays().map(o => o.getBoundingClientRect()), figure.clearance) : figure.box && onScreen(figure.box, stage)
  if (figure.kind === "boxed" && area === null) return UNMEASURED
  const frame = area && measureFrame(svg, area, covers(), screen)
  return frame ? { kind: "fitted", frame } : CRAMPED
}

function onScreen(box: Rect, stage: Rect): Rect {
  return { left: stage.left + box.left, top: stage.top + box.top, right: stage.left + box.right, bottom: stage.top + box.bottom }
}

function measureFrame(svg: SVGSVGElement, area: Rect, covers: readonly Element[], screen: Screen): Frame | null {
  const toScreen = svg.getScreenCTM()
  if (!toScreen || toScreen.a <= 0) return null
  const toSvg = toScreen.inverse()
  const topLeft = new DOMPoint(area.left, area.top).matrixTransform(toSvg)
  const bottomRight = new DOMPoint(area.right, area.bottom).matrixTransform(toSvg)
  const px = 1 / toScreen.a
  const bleed = bleedBelow(area, covers.map(c => c.getBoundingClientRect())) * px
  return { area: { left: topLeft.x, top: topLeft.y, right: bottomRight.x, bottom: bottomRight.y }, bleed, px, screen }
}

function sameFraming(framing: Framing, next: Framing): boolean {
  if (framing.kind !== "fitted" || next.kind !== "fitted") return framing.kind === next.kind
  return sameFrame(framing.frame, next.frame)
}

function sameFrame(a: Frame, b: Frame): boolean {
  return a.screen === b.screen && a.px === b.px && a.bleed === b.bleed && a.area.left === b.area.left && a.area.top === b.area.top && a.area.right === b.area.right && a.area.bottom === b.area.bottom
}
