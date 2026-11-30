import { useEffect, useRef, type ReactNode } from "react"
import { CopyButton } from "../copy/CopyButton.tsx"
import type { Person } from "../data/assembly.ts"
import type { Where } from "../forms/form.ts"
import type { Glyph } from "../glyph/glyph.ts"
import { GlyphIcon } from "../glyph/GlyphIcon.tsx"
import type { Colored } from "../paint/registry.ts"
import { birth, constituencyLong, numberFormat } from "./format.ts"
import { seatFact, type ShownSeat } from "./seat.ts"

type Props = {
  deputy: Person
  seat: ShownSeat
  open: boolean
  colored: Colored
  place: Extract<Where, { kind: "part" }> | null
  layoutGlyph: Glyph
  outOfView: string | null
  officialPage: string | undefined
  address: ReactNode
  closable: boolean
  onClose: () => void
}

export function DeputyPanel({ deputy, seat, open, colored, place, layoutGlyph, outOfView, officialPage, address, closable, onClose }: Props) {
  const scroller = useRef<HTMLElement>(null)
  const color = deputy.politicalGroup.color
  const fact = seatFact(seat)

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [deputy.id])

  return (
    <aside
      ref={scroller}
      className={`deputy-panel${open ? " open" : ""}`}
      aria-labelledby="deputy-panel-title"
      inert={!open}
      {...(open ? { "data-obstacle": "" } : {})}
    >
      <div className="panel-bar">
        <CopyButton
          className="panel-copy"
          text={() => location.href}
          label="Copier le lien"
          done="Lien copié"
          fieldLabel="Lien de la fiche"
          icon={<LinkIcon />}
        />
        {closable && (
          <button className="panel-close" onClick={onClose} aria-label="Fermer la fiche" title="Fermer (Échap)">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5 5 L15 15 M15 5 L5 15" />
            </svg>
          </button>
        )}
      </div>
      <div className="portrait">
        <img className="portrait-photo" src={deputy.photo ?? undefined} alt="" style={{ borderColor: color }} />
      </div>
      <div className="panel-identity">
        <span className="civility">{deputy.civility}</span>
        <h2 id="deputy-panel-title">
          {deputy.first_name} {deputy.last_name}
        </h2>
        <span className="panel-group">
          <span className="dot" style={{ background: color }} />
          {deputy.politicalGroup.name} ({deputy.politicalGroup.short})
        </span>
      </div>
      {address}
      <ul className="panel-facts">
        <li>{constituencyLong(deputy)}</li>
        <li>
          {birth(deputy)} · {deputy.age} ans
        </li>
        {fact !== null && (
          <li>
            {fact} <span className="fact-label">siège</span>
          </li>
        )}
      </ul>
      <section className="panel-section">
        <h3>Dans la vue actuelle</h3>
        {outOfView === null ? (
          <>
            <CurrentValue colored={colored} deputy={deputy} drawnAmong={seat.kind === "drawn" ? seat.among : null} />
            {place && <LayoutValue place={place} glyph={layoutGlyph} />}
          </>
        ) : (
          <p className="panel-value muted">{outOfView}</p>
        )}
      </section>
      {officialPage && (
        <a className="official-link" href={officialPage} target="_blank" rel="noreferrer">
          <img src="/logo-gris.png" alt="" width={24} /> Fiche sur le site de l'Assemblée ↗
        </a>
      )}
      <section className="panel-section">
        <h3>Votes</h3>
        <p className="panel-placeholder">Les positions de vote seront affichées ici.</p>
      </section>
    </aside>
  )
}

function LinkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6.6 9.4a2.6 2.6 0 0 0 3.7 0l2.4-2.4a2.6 2.6 0 0 0-3.7-3.7l-.9.9M9.4 6.6a2.6 2.6 0 0 0-3.7 0L3.3 9a2.6 2.6 0 0 0 3.7 3.7l.9-.9" />
    </svg>
  )
}

function CurrentValue({ colored: { reading, paint }, deputy, drawnAmong }: { colored: Colored; deputy: Person; drawnAmong: number | null }) {
  const value = reading.lineOf(deputy.id)
  if (!value) return null
  const color = paint.colorOf(deputy.id)
  const { legend } = paint
  switch (legend.kind) {
    case "swatches": {
      const key = legend.keyOf(deputy.id)
      const count = legend.swatches.find(swatch => swatch.key === key)?.members.length ?? 0
      return (
        <p className="panel-value">
          <span className="dot" style={{ background: color }} />
          <span className="panel-value-label">{value.label}</span>
          <span className="muted">
            {value.caption && `· ${value.caption} `}
            {drawnAmong !== null && `· ${count} député${count > 1 ? "s" : ""} sur ${drawnAmong}`}
          </span>
        </p>
      )
    }
    case "ramp": {
      const [from, to] = legend.gradient
      const span = legend.max - legend.min || 1
      const percent = (n: number) => `${((n - legend.min) / span) * 100}%`
      const at = legend.valueOf(deputy.id)
      return (
        <div className="panel-scale">
          <p className="panel-value">
            <span className="panel-value-label">{value.label}</span>
            {value.caption && <span className="muted">· {value.caption}</span>}
          </p>
          <div className="mini-scale" style={{ background: `linear-gradient(to right in oklab, ${from}, ${to})` }}>
            <span className="mini-mean" style={{ left: percent(legend.mean) }} />
            {at !== null && <span className="mini-marker" style={{ left: percent(at), background: color }} />}
          </div>
          <div className="mini-labels">
            <span>{numberFormat.format(legend.min)}</span>
            <span className="mini-mean-label" style={{ left: percent(legend.mean) }}>
              {numberFormat.format(legend.mean)}
              {legend.unit && ` ${legend.unit}`} en moyenne
            </span>
            <span>{numberFormat.format(legend.max)}</span>
          </div>
        </div>
      )
    }
  }
}

function LayoutValue({ place: { part, within }, glyph }: { place: Extract<Where, { kind: "part" }>; glyph: Glyph }) {
  const count = part.members.length
  return (
    <p className="panel-value">
      <GlyphIcon glyph={glyph} size={16} className="line-glyph" />
      <span className="panel-value-label">{part.label}</span>
      <span className="muted">
        {part.caption && `· ${part.caption} `}· {count} député{count > 1 ? "s" : ""} dans {within}
      </span>
    </p>
  )
}
