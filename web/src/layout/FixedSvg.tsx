import type { MouseEvent, PointerEvent, ReactNode, RefObject } from "react"

export type FixedHandlers = {
  readonly onHover: (e: PointerEvent) => void
  readonly onLeave: () => void
  readonly onDown: (e: PointerEvent) => void
  readonly onTap: (e: MouseEvent) => void
}

type Props = FixedHandlers & { viewBox: string; svgRef: RefObject<SVGSVGElement | null>; children: ReactNode }

export function FixedSvg({ viewBox, svgRef, children, onHover, onLeave, onDown, onTap }: Props) {
  return (
    <svg ref={svgRef} className="fixed-svg" viewBox={viewBox} onPointerDown={onDown} onPointerMove={onHover} onPointerLeave={onLeave} onClick={onTap}>
      {children}
    </svg>
  )
}
