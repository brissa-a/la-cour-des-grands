import { useCallback, useLayoutEffect, useState, type RefObject } from "react"
import { blockOnStage, sameBlock, type Block } from "./block.ts"

type Parts = {
  readonly svg: RefObject<SVGSVGElement | null>
  readonly phrase: RefObject<HTMLElement | null>
  readonly legend: RefObject<HTMLElement | null>
  readonly controls: RefObject<HTMLElement | null>
}

// Measured after every render, like the stage frame, so that a phrase or a legend changed by the data moves the block in the same frame.
export function useBlockFit(enabled: boolean, ratio: number, { svg, phrase, legend, controls }: Parts): Block | null {
  const [block, setBlock] = useState<Block | null>(null)

  const measure = useCallback(() => {
    const stage = svg.current
    const phraseElement = phrase.current
    const legendElement = legend.current
    const fixed = controls.current ? [controls.current.getBoundingClientRect()] : []
    const next = enabled && stage && phraseElement && legendElement ? measureBlock(stage, phraseElement, legendElement, ratio, fixed) : null
    setBlock(previous => (sameBlock(previous, next) ? previous : next))
  }, [enabled, ratio, svg, phrase, legend, controls])

  useLayoutEffect(measure)

  useLayoutEffect(() => {
    if (!enabled) return
    const observer = new ResizeObserver(measure)
    for (const element of [svg.current, phrase.current, legend.current, controls.current, ...document.querySelectorAll("[data-overlay]")]) if (element) observer.observe(element)
    return () => observer.disconnect()
  }, [enabled, measure, svg, phrase, legend, controls])

  return block
}

function measureBlock(svg: SVGSVGElement, phrase: HTMLElement, legend: HTMLElement, ratio: number, fixed: readonly DOMRect[]): Block | null {
  const overlays = [...document.querySelectorAll("[data-overlay]")].map(overlay => overlay.getBoundingClientRect())
  return blockOnStage(svg.getBoundingClientRect(), overlays, { ratio, phraseHeight: phrase.offsetHeight, legendHeight: legend.offsetHeight }, fixed)
}
