import { useEffect, useRef, type ReactNode } from "react"
import type { VoteId } from "../votes/voteId.ts"
import type { Vote, VoteIndex } from "../votes/votes.ts"
import type { SheetEvent } from "./bottomSheet.ts"
import { handleLabel, type VoteBox } from "./voteBox.ts"
import { ChosenVote, useVoteLists, VoteLists } from "./VotesPanel.tsx"

const BODY_ID = "phone-sheet-body"
const LIST_GAP = 8

type Props = {
  up: boolean
  index: () => Promise<VoteIndex>
  chosen: VoteId | null
  kept: Vote | null
  box: VoteBox
  asking: string | null
  ask: number
  search: ReactNode
  share: ReactNode
  footer: ReactNode
  onMove: (event: SheetEvent) => void
  onPick: (vote: Vote) => void
  onDrop: () => void
  onRetry: () => void
}

export function PhoneSheet({ up, index, chosen, kept, box, asking, ask, search, share, footer, onMove, onPick, onDrop, onRetry }: Props) {
  const lists = useVoteLists(index, kept)
  const sheet = useRef<HTMLElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const votes = useRef<HTMLDivElement>(null)

  const showList = () => {
    const scroller = sheet.current
    const list = votes.current
    if (!scroller || !list) return
    const below = (top.current?.offsetHeight ?? 0) + LIST_GAP
    scroller.scrollTo({ top: Math.max(0, list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - below) })
  }

  useEffect(() => {
    if (ask !== 0) showList()
  }, [ask])

  return (
    <section ref={sheet} className={`phone-sheet${up ? " up" : ""}`} aria-label="Votes">
      <div ref={top} className="phone-sheet-top">
        <div className="phone-sheet-handle-row">
          <button type="button" className="phone-sheet-handle" aria-expanded={up} aria-controls={BODY_ID} onClick={() => onMove("handle")}>
            <span className="dock-handle" aria-hidden="true" />
            <span className="phone-sheet-label">{handleLabel(box)}</span>
          </button>
          {box.kind === "waiting" && box.retry && (
            <button type="button" className="vote-slot-act" onClick={onRetry}>
              Réessayer
            </button>
          )}
        </div>
        <div onFocus={() => onMove("search")}>{search}</div>
      </div>
      <div id={BODY_ID} className="phone-sheet-body" hidden={!up}>
        <ChosenVote box={box} onDrop={onDrop} onRetry={onRetry} onChoose={showList} />
        {share}
        <div ref={votes} className="phone-sheet-votes">
          {asking && <p className="votes-ask">{asking}</p>}
          <VoteLists lists={lists} chosen={chosen} onPick={onPick} />
        </div>
        {footer}
      </div>
    </section>
  )
}
