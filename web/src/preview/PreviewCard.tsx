import { useLayoutEffect, useRef } from "react"
import type { DeputyId, Person } from "../data/assembly.ts"
import type { CardPolicy } from "../forms/form.ts"
import type { Glyph } from "../glyph/glyph.ts"
import { GlyphIcon } from "../glyph/GlyphIcon.tsx"
import { constituencyShort } from "../profile/format.ts"
import { Portrait } from "../profile/Portrait.tsx"
import type { Line } from "../sources/shapes.ts"
import type { ColorLine } from "./lines.ts"
import type { Direction } from "./neighbours.ts"
import { placeAbove, placeBeside, type Placement, type PlacementInput, type Rect, type Side } from "./placement.ts"
import { cardShown, usePreview, type PreviewStore } from "./previewStore.ts"

const MARGIN = 8

const PLACERS: Readonly<Record<CardPolicy, (input: PlacementInput) => Placement>> = { beside: placeBeside, above: placeAbove }

export type Opens = { readonly kind: "panel"; readonly onStep: (direction: Direction) => void } | { readonly kind: "site" }

const OPEN_TEXTS: Readonly<Record<Opens["kind"], { readonly hint: string; readonly button: string }>> = {
  panel: { hint: "Cliquer pour ouvrir la fiche", button: "Voir la fiche ›" },
  site: { hint: "Cliquer pour voir sa fiche sur le site ↗", button: "Voir sa fiche sur le site ↗" },
}

export type CardLines = { readonly color: ColorLine | null; readonly layout: Line | null }

type Props = {
  store: PreviewStore
  people: ReadonlyMap<DeputyId, Person>
  lines: (id: DeputyId) => CardLines
  layoutGlyph: Glyph
  selected: DeputyId | null
  hint: boolean
  opens: Opens
  onOpen: (id: DeputyId) => void
}

export function PreviewCard({ store, people, lines, layoutGlyph, selected, hint, opens, onOpen }: Props) {
  const { card } = usePreview(store)
  const ref = useRef<HTMLDivElement>(null)
  const side = useRef<Side | null>(null)
  const deputy = card ? people.get(card.id) : undefined
  const visible = cardShown(card, selected)
  const geometry = card?.geometry ?? null
  const tapped = card?.via === "tap"

  useLayoutEffect(() => {
    const element = ref.current
    if (!element || !visible || !geometry) {
      side.current = null
      return
    }
    const input = {
      anchor: geometry.anchor,
      width: element.offsetWidth,
      height: element.offsetHeight,
      bounds: stageBounds(),
      obstacles: obstacles(),
      dots: geometry.dots(),
      dotRadius: geometry.dotRadius,
      keep: side.current,
    }
    const placement = PLACERS[geometry.card](input)
    side.current = placement.side
    element.dataset.side = placement.side
    element.style.transform = `translate3d(${placement.left}px, ${placement.top}px, 0)`
    element.style.setProperty("--arrow", `${placement.arrow}px`)
    element.style.setProperty("--leader", `${placement.leader}px`)
  }, [card, visible, geometry, lines, hint])

  if (!deputy) return null
  const { color: colorLine, layout: layoutLine } = lines(deputy.id)

  return (
    <div
      ref={ref}
      className={`preview-card${visible ? " visible" : ""}${tapped ? " tapped" : ""}`}
      role={tapped ? "group" : "tooltip"}
      aria-label={tapped ? "Député choisi sur la figure" : undefined}
      aria-live={tapped ? "polite" : undefined}
      aria-hidden={!visible}
      lang="fr"
    >
      <span className="preview-leader" />
      <div className="preview-body">
        <Portrait deputy={deputy} className="preview-photo" />
        <div className="preview-text">
          <span className="preview-name">
            {deputy.first_name} {deputy.last_name}
          </span>
          <span className="preview-group">
            <span className="dot" style={{ background: deputy.politicalGroup.color }} />
            {deputy.politicalGroup.short}
          </span>
          <span className="preview-constituency">{constituencyShort(deputy)}</span>
          {colorLine && (
            <span className={`preview-value${colorLine.missing ? " missing" : ""}`}>
              <span className="value-dot" style={{ background: colorLine.color }} />
              <span>
                {colorLine.label}
                {colorLine.caption && <span className="value-caption"> · {colorLine.caption}</span>}
              </span>
            </span>
          )}
          {layoutLine && (
            <span className={`preview-value${layoutLine.missing ? " missing" : ""}`}>
              <GlyphIcon glyph={layoutGlyph} size={14} className="line-glyph" />
              <span>
                {layoutLine.label}
                {layoutLine.caption && <span className="value-caption"> · {layoutLine.caption}</span>}
              </span>
            </span>
          )}
          {hint && !tapped && <span className="preview-hint">{OPEN_TEXTS[opens.kind].hint}</span>}
        </div>
      </div>
      {tapped && opens.kind === "site" && (
        <button type="button" className="preview-open" onClick={() => onOpen(deputy.id)}>
          {OPEN_TEXTS.site.button}
        </button>
      )}
      {tapped && opens.kind === "panel" && (
        <div className="preview-steps">
          <button type="button" className="preview-step" aria-label="Député voisin à gauche" onClick={() => opens.onStep("left")}>
            ‹
          </button>
          <button type="button" className="preview-step-open" onClick={() => onOpen(deputy.id)}>
            {OPEN_TEXTS.panel.button}
          </button>
          <button type="button" className="preview-step" aria-label="Député voisin à droite" onClick={() => opens.onStep("right")}>
            ›
          </button>
        </div>
      )}
    </div>
  )
}

function stageBounds(): Rect {
  const stage = document.querySelector(".stage")?.getBoundingClientRect()
  return {
    left: (stage?.left ?? 0) + MARGIN,
    top: (stage?.top ?? 0) + MARGIN,
    right: (stage?.right ?? innerWidth) - MARGIN,
    bottom: (stage?.bottom ?? innerHeight) - MARGIN,
  }
}

function obstacles(): Rect[] {
  return [...document.querySelectorAll("[data-obstacle]")].map(element => element.getBoundingClientRect())
}
