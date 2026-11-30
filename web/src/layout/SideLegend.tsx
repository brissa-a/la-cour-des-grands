import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react"
import type { DeputyId } from "../data/assembly.ts"
import type { Paint } from "../paint/paint.ts"
import { keepInStage } from "./placePopups.ts"
import { cardShown, type PreviewStore } from "../preview/previewStore.ts"
import { usePreview } from "../preview/usePreview.ts"
import { numberFormat } from "../profile/format.ts"
import { DARK, keyOfDeputy, litKey, membersLit, pressedOn, rampAt, rampMark, UNVOICED, type LegendValue, type Light, type RampLegend, type SideLegend as Model } from "./sideLegend.ts"

type Props = {
  legend: Model
  colorOf: Paint["colorOf"]
  store: PreviewStore
  selected: DeputyId | null
  onLight: (members: readonly DeputyId[] | null) => void
}

const CAUTION_ID = "side-legend-caution"

export function SideLegend({ legend, colorOf, store, selected, onLight }: Props) {
  const [light, setLight] = useState<Light>(DARK)
  const [info, setInfo] = useState(false)
  const tip = useRef<HTMLParagraphElement>(null)
  const { target, card } = usePreview(store)
  const focused = target ?? (cardShown(card, selected) ? card.id : null)
  const lit = litKey(light)

  useEffect(() => onLight(lit === null ? null : membersLit(legend, lit)), [legend, lit, onLight])
  useEffect(() => () => onLight(null), [onLight])
  useLayoutEffect(() => {
    if (info && tip.current) keepInStage(tip.current)
  }, [info])

  if (legend.kind === "ramp") return <Ramp legend={legend.legend} ticks={legend.ticks} colorOf={colorOf} focused={focused} selected={selected} />

  const mine = focused === null ? null : keyOfDeputy(legend, focused)
  const chosen = selected === null ? null : keyOfDeputy(legend, selected)
  const row = (value: LegendValue) => (
    <ValueRow
      key={value.key}
      value={value}
      pressed={light.pressed === value.key}
      mine={value.key === mine}
      chosen={value.key === chosen}
      onEnter={() => setLight(current => ({ ...current, hovered: value.key }))}
      onLeave={() => setLight(current => ({ ...current, hovered: null }))}
      onPress={() => setLight(current => pressedOn(current, value.key))}
    />
  )
  const infoButton = <InfoButton open={info} onToggle={() => setInfo(!info)} />

  return (
    <div className="side-legend">
      <ul className="side-legend-list">
        {legend.kind === "values" ? legend.values.map(row) : legend.cast.map(row)}
        {legend.kind === "values" && legend.emptySeats && (
          <li>
            <span className="side-legend-row">
              <span className="legend-dot hollow" />
              <b>{legend.emptySeats.count}</b> {legend.emptySeats.label}
            </span>
          </li>
        )}
        {legend.kind === "vote" && legend.unvoiced && (
          <>
            <li className="side-legend-head" onPointerEnter={hoverOnly(() => setLight(current => ({ ...current, hovered: UNVOICED })))} onPointerLeave={() => setLight(current => ({ ...current, hovered: null }))}>
              <button type="button" className="side-legend-row" aria-pressed={light.pressed === UNVOICED} onClick={() => setLight(current => pressedOn(current, UNVOICED))}>
                <b>{legend.unvoiced.count}</b> {legend.unvoiced.label}
              </button>
              {infoButton}
            </li>
            {legend.unvoiced.parts.map(row)}
          </>
        )}
      </ul>
      {legend.kind === "vote" && legend.unvoiced === null && <p className="side-legend-note">Bon à savoir sur ce vote{infoButton}</p>}
      {legend.kind === "vote" && (
        <p className="side-legend-tip" data-popup="" id={CAUTION_ID} role="note" hidden={!info} ref={tip}>
          {legend.caution}
        </p>
      )}
    </div>
  )
}

type RowProps = { value: LegendValue; pressed: boolean; mine: boolean; chosen: boolean; onEnter: () => void; onLeave: () => void; onPress: () => void }

function ValueRow({ value, pressed, mine, chosen, onEnter, onLeave, onPress }: RowProps) {
  const classes = [mine && "mine", chosen && "chosen"].filter(Boolean).join(" ") || undefined
  const content = (
    <>
      <span className={value.hollow ? "legend-dot hollow" : "legend-dot"} style={value.hollow ? undefined : { background: value.color }} />
      <b>{value.count}</b> {value.label}
    </>
  )
  if (value.members.length === 0)
    return (
      <li className={classes}>
        <span className="side-legend-row">{content}</span>
      </li>
    )
  return (
    <li className={classes} onPointerEnter={hoverOnly(onEnter)} onPointerLeave={onLeave}>
      <button type="button" className="side-legend-row" aria-pressed={pressed} onClick={onPress}>
        {content}
      </button>
    </li>
  )
}

function InfoButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="side-legend-info" aria-label="Bon à savoir sur ce vote" title="Bon à savoir sur ce vote" aria-expanded={open} aria-controls={CAUTION_ID} onClick={onToggle}>
      ⓘ
    </button>
  )
}

function hoverOnly(action: () => void) {
  return (e: PointerEvent) => {
    if (e.pointerType === "mouse") action()
  }
}

type RampProps = { legend: RampLegend; ticks: readonly number[]; colorOf: Paint["colorOf"]; focused: DeputyId | null; selected: DeputyId | null }

function Ramp({ legend, ticks, colorOf, focused, selected }: RampProps) {
  const [from, to] = legend.gradient
  const unit = legend.unit ? ` ${legend.unit}` : ""
  const at = (value: number) => `${rampAt(legend, value)}%`
  const mark = rampMark(legend, focused, selected)
  return (
    <div className="side-legend side-ramp" role="group" aria-label={legend.title}>
      <div className="side-ramp-row">
        <b>
          {numberFormat.format(legend.min)}
          {unit}
        </b>
        <div className="side-ramp-scale">
          <span className="side-ramp-bar" style={{ background: `linear-gradient(to right in oklab, ${from}, ${to})` }} />
          {ticks.map(tick => (
            <span key={tick} className="side-ramp-tick" style={{ left: at(tick) }}>
              {numberFormat.format(tick)}
            </span>
          ))}
          <span className="side-ramp-mean" style={{ left: at(legend.mean) }} />
          {mark && (
            <span className="side-ramp-mark" style={{ left: `${mark.at}%`, background: colorOf(mark.id) }}>
              <b>
                {numberFormat.format(mark.value)}
                {unit}
              </b>
            </span>
          )}
        </div>
        <b>
          {numberFormat.format(legend.max)}
          {unit}
        </b>
      </div>
      <p className="side-ramp-caption">
        <b>
          {numberFormat.format(legend.mean)}
          {unit}
        </b>{" "}
        en moyenne (trait bleu)
        {legend.missing > 0 && ` · ${legend.missing} non renseigné${legend.missing > 1 ? "s" : ""}`}
        {!legend.unit && ` · ${legend.title}`}
      </p>
    </div>
  )
}
