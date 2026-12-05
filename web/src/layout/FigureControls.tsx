import type { ReactNode, RefObject } from "react"
import { ZOOM_STEP } from "./zoom.ts"

type Props = {
  controlsRef: RefObject<HTMLDivElement | null>
  help: "mouse" | "touch" | null
  photos: ReactNode
  onZoom: (logFactor: number) => void
}

const HELP = {
  mouse: "Survolez un point pour voir qui siège là, cliquez pour ouvrir sa fiche.",
  touch: "Touchez un point pour voir qui siège là, puis sa carte pour ouvrir sa fiche. Deux touches rapides zooment.",
} as const

export function FigureControls({ controlsRef, help, photos, onZoom }: Props) {
  return (
    <div className="figure-controls" ref={controlsRef} data-obstacle="">
      {help && <p className="figure-help">{HELP[help]}</p>}
      <div className="figure-row">
        {photos}
        <div className="zoom-pair" role="group" aria-label="Zoom sur la figure">
          <button type="button" className="zoom-button" aria-label="Zoomer" title="Zoomer (ou double-clic, deux touches rapides, touche +, molette, pincer)" onClick={() => onZoom(ZOOM_STEP)}>
            +
          </button>
          <button type="button" className="zoom-button" aria-label="Dézoomer" title="Dézoomer (ou touche −, Maj et double-clic, une touche à deux doigts)" onClick={() => onZoom(-ZOOM_STEP)}>
            −
          </button>
        </div>
      </div>
    </div>
  )
}
