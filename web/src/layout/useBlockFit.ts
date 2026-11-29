import { useCallback, useLayoutEffect, useState, type RefObject } from "react"
import { fitBlock, sameBlock, type Block } from "./block.ts"
import { freeArea, type Clearance } from "./freeArea.ts"

const MARGIN: Clearance = { x: 16, y: 16 }

type Parts = {
  readonly svg: RefObject<SVGSVGElement | null>
  readonly phrase: RefObject<HTMLElement | null>
  readonly legend: RefObject<HTMLElement | null>
}

// Measured after every render, like the stage frame, so that a phrase or a legend changed by the data moves the block in the same frame.
export function useBlockFit(enabled: boolean, ratio: number, { svg, phrase, legend }: Parts): Block | null {
  const [block, setBlock] = useState<Block | null>(null)

  const measure = useCallback(() => {
    const stage = svg.current
    const phraseElement = phrase.current
    const legendElement = legend.current
    const next = enabled && stage && phraseElement && legendElement ? measureBlock(stage, phraseElement, legendElement, ratio) : null
    setBlock(previous => (sameBlock(previous, next) ? previous : next))
  }, [enabled, ratio, svg, phrase, legend])

  useLayoutEffect(measure)

  useLayoutEffect(() => {
    if (!enabled) return
    const observer = new ResizeObserver(measure)
    for (const element of [svg.current, phrase.current, legend.current, ...document.querySelectorAll("[data-overlay]")]) if (element) observer.observe(element)
    return () => observer.disconnect()
  }, [enabled, measure, svg, phrase, legend])

  return block
}

function measureBlock(svg: SVGSVGElement, phrase: HTMLElement, legend: HTMLElement, ratio: number): Block | null {
  const stage = svg.getBoundingClientRect()
  const overlays = [...document.querySelectorAll("[data-overlay]")].map(overlay => overlay.getBoundingClientRect())
  const area = freeArea(stage, overlays, MARGIN)
  if (!area) return null
  const inStage = { left: area.left - stage.left, top: area.top - stage.top, right: area.right - stage.left, bottom: area.bottom - stage.top }
  return fitBlock({ area: inStage, ratio, phraseHeight: phrase.offsetHeight, legendHeight: legend.offsetHeight })
}
