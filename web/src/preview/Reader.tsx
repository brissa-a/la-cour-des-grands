import type { DeputyId, Person } from "../data/assembly.ts"
import { CloseIcon } from "../panel/PanelParts.tsx"
import { constituencyShort } from "../profile/format.ts"
import { Portrait } from "../profile/Portrait.tsx"
import type { ColorLine } from "./lines.ts"
import type { Direction } from "./neighbours.ts"

type Props = {
  deputy: Person
  colorLine: (id: DeputyId) => ColorLine | null
  onOpen: (id: DeputyId) => void
  onStep: (from: DeputyId, direction: Direction) => void
  onClose: () => void
}

export function Reader({ deputy, colorLine, onOpen, onStep, onClose }: Props) {
  const value = colorLine(deputy.id)
  const open = () => onOpen(deputy.id)
  return (
    <div className="reader" role="region" aria-label="Député choisi sur la figure" aria-live="polite">
      <div className="reader-top">
        <button type="button" className="reader-main" onClick={open} aria-label={`Ouvrir la fiche de ${deputy.civility} ${deputy.first_name} ${deputy.last_name}`}>
          <Portrait deputy={deputy} className="preview-photo reader-photo" />
          <span className="preview-text">
            <span className="preview-name">
              {deputy.first_name} {deputy.last_name}
            </span>
            <span className="preview-group">
              <span className="dot" style={{ background: deputy.politicalGroup.color }} />
              {deputy.politicalGroup.short}
              <span className="muted"> · {constituencyShort(deputy)}</span>
            </span>
            {value && (
              <span className={`preview-value${value.missing ? " missing" : ""}`}>
                <span className="value-dot" style={{ background: value.color }} />
                {value.label}
                {value.caption && <span className="value-caption"> · {value.caption}</span>}
              </span>
            )}
          </span>
        </button>
        <button type="button" className="icon-button reader-close" onClick={onClose} aria-label="Fermer">
          <CloseIcon size={20} />
        </button>
      </div>
      <div className="reader-steps">
        <button type="button" className="reader-step" onClick={() => onStep(deputy.id, "left")} aria-label="Député voisin à gauche">
          ‹
        </button>
        <button type="button" className="reader-open" onClick={open}>
          Voir la fiche ›
        </button>
        <button type="button" className="reader-step" onClick={() => onStep(deputy.id, "right")} aria-label="Député voisin à droite">
          ›
        </button>
      </div>
    </div>
  )
}
