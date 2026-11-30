import type { RefObject } from "react"
import { EmbedButton } from "../embed/EmbedButton.tsx"
import { ZOOM_STEP } from "./zoom.ts"

type Props = {
  controlsRef: RefObject<HTMLDivElement | null>
  help: "mouse" | "touch" | null
  zoomedIn: boolean
  photos: boolean
  embedCode: (() => string) | null
  onPhotos: () => void
  onZoom: (logFactor: number) => void
  onWhole: () => void
}

const HELP = {
  mouse: "Survolez un point pour voir qui siège là, cliquez pour ouvrir sa fiche.",
  touch: "Touchez un point pour voir qui siège là, une seconde fois pour ouvrir sa fiche.",
} as const

export function FigureControls({ controlsRef, help, zoomedIn, photos, embedCode, onPhotos, onZoom, onWhole }: Props) {
  return (
    <div className="figure-controls" ref={controlsRef} data-obstacle="">
      {help && <p className="figure-help">{HELP[help]}</p>}
      <div className="zoom-controls">
        <div className="zoom-options">
          {zoomedIn && (
            <button type="button" className="zoom-button text" onClick={onWhole}>
              Vue entière
            </button>
          )}
          <button type="button" className="zoom-button text" aria-pressed={photos} title="Afficher les photos des députés dans les points" onClick={onPhotos}>
            Photos
          </button>
          {embedCode && <EmbedButton code={embedCode} place="figure" />}
        </div>
        <div className="zoom-pair" role="group" aria-label="Zoom sur la figure">
          <button type="button" className="zoom-button" aria-label="Zoomer" title="Zoomer (ou double-clic, touche +, molette, pincer)" onClick={() => onZoom(ZOOM_STEP)}>
            +
          </button>
          <button type="button" className="zoom-button" aria-label="Dézoomer" title="Dézoomer (ou touche −, Maj et double-clic)" onClick={() => onZoom(-ZOOM_STEP)}>
            −
          </button>
        </div>
      </div>
    </div>
  )
}
