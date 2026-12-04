import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { shortDate } from "../profile/format.ts"
import { Highlight } from "../search/Highlight.tsx"
import { useLoaded, useVoteFinder, useVoteResults, type Loaded } from "../votes/useVoteFinder.ts"
import type { VoteId } from "../votes/voteId.ts"
import { latestMajors, type VoteFinder, type VoteMatch } from "../votes/voteSearch.ts"
import { voteTitle, type Vote, type VoteIndex, type VoteLabels } from "../votes/votes.ts"
import { Chevron, CloseIcon, SearchIcon } from "./PanelParts.tsx"
import type { VoteBox } from "./voteBox.ts"
import { clipped, listNote, searchLabel, searchStatus, withFound } from "./votesList.ts"

const PANEL_ID = "votes-panel"

type Props = {
  folded: boolean
  index: () => Promise<VoteIndex>
  finder: () => Promise<VoteFinder>
  voteCount: number | null
  chosen: VoteId | null
  kept: Vote | null
  box: VoteBox
  asking: string | null
  ask: number
  share: ReactNode
  footer: ReactNode
  onPick: (vote: Vote) => void
  onDrop: () => void
  onRetry: () => void
  onFold: () => void
}

type FocusAfterFold = "pill" | "panel"

export function VotesPanel({ folded, index, finder, voteCount, chosen, kept, box, asking, ask, share, footer, onPick, onDrop, onRetry, onFold }: Props) {
  const [query, setQuery] = useState("")
  const lists = useVoteLists(index, kept)
  const { state, load } = useVoteFinder(finder)
  const results = useVoteResults(state, query)
  const panel = useRef<HTMLElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const pill = useRef<HTMLButtonElement>(null)
  const foldButton = useRef<HTMLButtonElement>(null)
  const focusAfterFold = useRef<FocusAfterFold | null>(null)

  const focusSearch = () => {
    panel.current?.scrollTo({ top: 0 })
    input.current?.focus()
  }

  useEffect(() => {
    if (ask !== 0) focusSearch()
  }, [ask])

  useEffect(() => {
    const target = focusAfterFold.current
    focusAfterFold.current = null
    if (target === "pill") pill.current?.focus()
    else if (target === "panel") foldButton.current?.focus()
  }, [folded])

  const fold = (then: FocusAfterFold) => {
    focusAfterFold.current = then
    onFold()
  }

  const pickFound = (vote: Vote) => {
    setQuery("")
    onPick(vote)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && query !== "") setQuery("")
  }

  const searched = query.trim() !== ""
  const status = searchStatus(state.status, query, results.length)
  const labels = labelsOf(lists)
  const loadSearch = () => {
    lists.load()
    load()
  }

  return (
    <>
      {folded && (
        <button
          ref={pill}
          type="button"
          className="votes-pill"
          data-above-stage=""
          onClick={() => fold("panel")}
          aria-label="Déplier le panneau des votes"
          title="Déplier le panneau des votes"
          aria-expanded={false}
          aria-controls={PANEL_ID}
        >
          <Chevron towards="right" />
          Votes
        </button>
      )}
      <aside ref={panel} id={PANEL_ID} className={`votes-panel${folded ? " folded" : ""}`} aria-label="Votes">
        <div className="votes-head">
          <h2>Votes</h2>
          <button
            ref={foldButton}
            type="button"
            className="icon-button"
            onClick={() => fold("pill")}
            aria-label="Replier le panneau des votes"
            title="Replier le panneau des votes"
            aria-expanded={true}
            aria-controls={PANEL_ID}
          >
            <Chevron towards="left" />
          </button>
        </div>
        <div className="votes-find">
          <label className="votes-label" htmlFor="votes-query">
            {searchLabel(voteCount)}
          </label>
          <div className="votes-field">
            <SearchIcon />
            <input
              ref={input}
              id="votes-query"
              type="search"
              autoComplete="off"
              placeholder="N° ou mots du titre"
              value={query}
              onChange={e => setQuery(e.target.value)}
              onFocus={loadSearch}
              onKeyDown={onKeyDown}
            />
            {query !== "" && (
              <button
                type="button"
                className="icon-button"
                aria-label="Effacer la recherche de vote"
                onClick={() => {
                  setQuery("")
                  input.current?.focus()
                }}
              >
                <CloseIcon size={18} />
              </button>
            )}
          </div>
          {status && <p className="votes-meta">{status}</p>}
          {searched && labels && results.length > 0 && (
            <div className="votes-hits">
              {results.map(result => (
                <VoteHit key={result.ref.id} result={result} labels={labels} onPick={pickFound} />
              ))}
            </div>
          )}
        </div>
        <ChosenVote box={box} onDrop={onDrop} onRetry={onRetry} onChoose={focusSearch} />
        {share}
        {asking && <p className="votes-ask">{asking}</p>}
        <VoteLists lists={lists} chosen={chosen} onPick={onPick} />
        {footer}
      </aside>
    </>
  )
}

export type Lists = { readonly list: Loaded<VoteIndex>; readonly load: () => void; readonly majors: readonly Vote[]; readonly found: readonly Vote[] }

export function useVoteLists(index: () => Promise<VoteIndex>, kept: Vote | null): Lists {
  const { state: list, load } = useLoaded(index)
  const majors = useMemo(() => (list.status === "ready" ? latestMajors(list.value.votes) : []), [list])
  const [found, setFound] = useState<readonly Vote[]>([])

  useEffect(load, [])

  useEffect(() => setFound(current => withFound(current, kept)), [kept])

  return { list, load, majors, found }
}

function labelsOf({ list }: Lists): VoteLabels | null {
  return list.status === "ready" ? list.value.labels : null
}

type ListsProps = { lists: Lists; chosen: VoteId | null; onPick: (vote: Vote) => void }

export function VoteLists({ lists, chosen, onPick }: ListsProps) {
  const { list, load, majors, found } = lists
  const labels = labelsOf(lists)
  return (
    <>
      {labels && found.length > 0 && (
        <section className="votes-list" aria-labelledby="votes-found-title">
          <h2 className="votes-eyebrow" id="votes-found-title">
            Déjà trouvés
          </h2>
          <div className="votes-rows">
            {found.map(vote => (
              <VoteRow key={vote.id} vote={vote} labels={labels} chosen={vote.id === chosen} tag={`Trouvé · n° ${vote.number}`} onPick={onPick} />
            ))}
          </div>
        </section>
      )}
      <section className="votes-list" aria-labelledby="votes-list-title">
        <h2 className="votes-eyebrow" id="votes-list-title">
          Grands votes
        </h2>
        {list.status === "ready" && <p className="votes-meta">{listNote(majors.length)}</p>}
        {list.status === "loading" && <p className="votes-meta">Chargement des votes…</p>}
        {list.status === "failed" && (
          <p className="votes-meta">
            Les votes n'ont pas pu être chargés.{" "}
            <button type="button" className="link-button" onClick={load}>
              Réessayer
            </button>
          </p>
        )}
        {labels && (
          <div className="votes-rows">
            {majors.map(vote => (
              <VoteRow key={vote.id} vote={vote} labels={labels} chosen={vote.id === chosen} tag={null} onPick={onPick} />
            ))}
          </div>
        )}
      </section>
    </>
  )
}

type RowProps = { vote: Vote; labels: VoteLabels; chosen: boolean; tag: string | null; onPick: (vote: Vote) => void }

function VoteRow({ vote, labels, chosen, tag, onPick }: RowProps) {
  const title = voteTitle(vote)
  return (
    <button type="button" className={`votes-row${chosen ? " on" : ""}`} aria-pressed={chosen} title={title} onClick={() => onPick(vote)}>
      {tag && (
        <>
          <span className="votes-tag">{tag}</span>{" "}
        </>
      )}
      <span className={`votes-result ${vote.result}`}>{labels.result[vote.result]}</span> · {clipped(title)}{" "}
      <span className="votes-dim">· {shortDate(vote.date)}</span>
    </button>
  )
}

type ChosenProps = { box: VoteBox; onDrop: () => void; onRetry: () => void; onChoose: () => void }

export function ChosenVote({ box, onDrop, onRetry, onChoose }: ChosenProps) {
  const drop = (
    <button type="button" className="vote-slot-act" onClick={onDrop}>
      Ne plus utiliser ce vote
    </button>
  )
  return (
    <section className={`vote-slot${box.kind === "vote" && box.hint === null ? " on" : ""}`} aria-labelledby="vote-slot-title" aria-live="polite">
      <h2 className="votes-eyebrow" id="vote-slot-title">
        Vote choisi
      </h2>
      <div className="vote-slot-box">
        {box.kind === "empty" && (
          <>
            <div className="vote-slot-text">
              <p className="vote-slot-none">Aucun vote choisi</p>
              {box.note && <p className="vote-slot-notice">{box.note}</p>}
            </div>
            <button type="button" className="vote-slot-act" onClick={onChoose}>
              Choisir un vote ›
            </button>
          </>
        )}
        {box.kind === "waiting" && (
          <>
            <p className="vote-slot-text vote-slot-notice">{box.text}</p>
            <div className="vote-slot-acts">
              {box.retry && (
                <button type="button" className="vote-slot-act" onClick={onRetry}>
                  Réessayer
                </button>
              )}
              {drop}
            </div>
          </>
        )}
        {box.kind === "vote" && (
          <div className="vote-slot-vote">
            <h3 className="vote-slot-title" title={voteTitle(box.vote)}>
              {box.title}
            </h3>
            <p className="vote-slot-meta">
              <span className={`votes-result ${box.vote.result}`}>{box.result}</span> le <time dateTime={box.vote.date}>{box.date}</time>
            </p>
            <p className="vote-slot-tally">{box.tally}</p>
            {box.notes.map(note => (
              <p key={note} className="vote-slot-sub">
                {note}
              </p>
            ))}
            <a className="vote-slot-sub vote-slot-link" href={box.vote.url} target="_blank" rel="noreferrer">
              n° {box.vote.number} sur le site de l'Assemblée ↗
            </a>
            <div className="vote-slot-acts">{drop}</div>
            {box.hint && <p className="vote-slot-hint">{box.hint}</p>}
          </div>
        )}
      </div>
    </section>
  )
}

function VoteHit({ result, labels, onPick }: { result: VoteMatch; labels: VoteLabels; onPick: (vote: Vote) => void }) {
  const vote = result.ref
  return (
    <button type="button" className="votes-row" onClick={() => onPick(vote)}>
      <span className={`votes-result ${vote.result}`}>{labels.result[vote.result]}</span> · <Highlight value={voteTitle(vote)} matches={result.matches} />{" "}
      <span className="votes-dim">
        · {shortDate(vote.date)} · n° {vote.number}
        {vote.kind !== "ordinary" && ` · ${labels.kind[vote.kind].toLocaleLowerCase("fr-FR")}`}
      </span>
    </button>
  )
}
