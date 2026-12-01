import { POSITION_COLORS } from "../sources/views.ts"
import type { DeputyId } from "../data/assembly.ts"
import { cardShown, type PreviewStore } from "../preview/previewStore.ts"
import { usePreview } from "../preview/usePreview.ts"
import type { VotePosition } from "../votes/positions.ts"
import type { VoteView } from "../votes/useVoteView.ts"
import type { VoteKind } from "../votes/votes.ts"

const ALWAYS_SHOWN: Readonly<Record<VoteKind, readonly VotePosition[]>> = {
  ordinary: ["for", "against", "abstain"],
  solemn: ["for", "against", "abstain"],
  censure_motion: ["for"],
}

type Props = {
  view: Exclude<VoteView, { status: "none" }>
  undrawn: readonly string[]
  legend: boolean
  store: PreviewStore
  selected: DeputyId | null
  onHover: (position: VotePosition | null) => void
}

// Drawn on the phone only, under the figure: the bottom sheet's handle names the vote and its box tells the rest.
export function VoteHeader({ view, undrawn, legend, store, selected, onHover }: Props) {
  const placement = { className: "vote-header panel", "data-obstacle": "" }
  const { target, card } = usePreview(store)
  const ready = view.status === "loading" ? view.previous : view.status === "ready" ? view : null
  if (ready === null) {
    const message = view.status === "loading" ? "Chargement du scrutin…" : "Scrutin indisponible."
    return (
      <p {...placement} className={`${placement.className} vote-status`}>
        {message}
      </p>
    )
  }

  const { vote, table, reading } = ready.read
  const focused = target ?? (cardShown(card, selected) ? card.id : null)
  const lit = focused === null ? undefined : reading.positions.get(focused)
  const chosen = selected === null ? undefined : reading.positions.get(selected)
  const positions = table.order.filter(p => reading.tally[p] > 0 || ALWAYS_SHOWN[vote.kind].includes(p))

  return (
    <section {...placement} className={`${placement.className}${view.status === "loading" ? " pending" : ""}`} aria-label="Scrutin">
      <ul className="vote-counts" onPointerLeave={() => onHover(null)}>
        {positions.map(position => {
          const classes = [legend && position === lit && "lit", legend && position === chosen && "chosen"].filter(Boolean).join(" ")
          return (
            <li key={position} className={classes || undefined} onPointerEnter={() => onHover(position)}>
              {legend && <span className="legend-dot" style={{ background: POSITION_COLORS[position] }} />}
              <span className="vote-count">{reading.tally[position]}</span> {table.label[position]}
            </li>
          )
        })}
      </ul>
      {undrawn.map(note => (
        <p key={note} className="vote-note">
          {note}
        </p>
      ))}
    </section>
  )
}
