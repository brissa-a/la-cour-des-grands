import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { blockOnStage, heldFit, sameFit, settledFit, type Fit, type Measured, type Shown } from "./block.ts"

type Parts = {
  readonly svg: RefObject<SVGSVGElement | null>
  readonly phrase: RefObject<HTMLElement | null>
  readonly legend: RefObject<HTMLElement | null>
  readonly controls: RefObject<HTMLElement | null>
}

// Measured after every render, like the stage frame, so that a phrase or a legend changed by the data moves the block in the same frame.
export function useBlockFit(enabled: boolean, ratio: number, zoomedIn: boolean, { svg, phrase, legend, controls }: Parts): Fit | null {
  const [fit, setFit] = useState<Fit | null>(null)
  const shown = useRef<Shown | null>(null)
  const held = useRef<Fit | null>(null)

  const measure = useCallback(() => {
    const stage = svg.current
    const phraseElement = phrase.current
    const legendElement = legend.current
    const controlsElement = controls.current
    held.current = heldFit(zoomedIn, held.current, shown.current?.current.fit ?? null)
    const next = enabled && stage && phraseElement && legendElement && controlsElement ? measureFit(stage, phraseElement, legendElement, controlsElement, ratio, held.current) : NOTHING
    const chosen = settledFit(shown.current, next)
    if (shown.current === null || !sameFit(chosen.fit, shown.current.current.fit)) {
      shown.current = { current: chosen, older: shown.current?.current ?? null }
      // Only a return within the frame is a flicker: across frames the stage or the phrase may have truly gone back.
      requestAnimationFrame(() => {
        if (shown.current) shown.current = { current: shown.current.current, older: null }
      })
    }
    setFit(previous => (sameFit(previous, chosen.fit) ? previous : chosen.fit))
  }, [enabled, ratio, zoomedIn, svg, phrase, legend, controls])

  useLayoutEffect(measure)

  useLayoutEffect(() => {
    if (!enabled) return
    const observer = new ResizeObserver(measure)
    for (const element of [svg.current, phrase.current, legend.current, controls.current, ...document.querySelectorAll("[data-overlay], [data-above-stage]")])
      if (element) observer.observe(element)
    return () => observer.disconnect()
  }, [enabled, measure, svg, phrase, legend, controls])

  return fit
}

const NOTHING: Measured = { fit: null, phraseHeight: 0 }

function measureFit(svg: SVGSVGElement, phrase: HTMLElement, legend: HTMLElement, controls: HTMLElement, ratio: number, held: Fit | null): Measured {
  const overlays = [...document.querySelectorAll("[data-overlay]")].map(overlay => overlay.getBoundingClientRect())
  const obstacles = [controls, ...document.querySelectorAll("[data-above-stage]")].map(obstacle => obstacle.getBoundingClientRect())
  const phraseHeight = phrase.offsetHeight
  return { fit: blockOnStage(svg.getBoundingClientRect(), overlays, { ratio, phraseHeight, legendHeight: legend.offsetHeight }, obstacles, held), phraseHeight }
}
