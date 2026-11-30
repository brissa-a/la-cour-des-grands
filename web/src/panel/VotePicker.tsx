import type { ReactNode, Ref } from "react"
import { VoteResult } from "../search/VoteResult.tsx"
import type { FinderState } from "../votes/useVoteFinder.ts"
import type { VoteMatch } from "../votes/voteSearch.ts"
import type { Vote } from "../votes/votes.ts"
import { CloseIcon, HeadText, SearchIcon } from "./PanelParts.tsx"
import type { ChosenVote, VoteRow } from "./rows.ts"
import { majorsTitle } from "./voteTexts.ts"

type IdleProps = { row: VoteRow; ref?: Ref<HTMLButtonElement>; onSearch: () => void; children?: ReactNode }

export function VoteIdle({ row, ref, onSearch, children }: IdleProps) {
  return (
    <button ref={ref} type="button" className="vote-change" onClick={onSearch} aria-label="Chercher un scrutin" title="Chercher un scrutin">
      <SearchIcon />
      <HeadText figures={row.figures} name={row.name} />
      {children}
    </button>
  )
}

type ChosenProps = { name: string; chosen: ChosenVote; ref?: Ref<HTMLButtonElement>; onChange: () => void; onClear: () => void }

export function VoteChosen({ name, chosen, ref, onChange, onClear }: ChosenProps) {
  return (
    <div className="vote-chosen">
      <button ref={ref} type="button" className="vote-change" onClick={onChange} aria-label={`Changer de scrutin${chosen.number === null ? "" : `, n° ${chosen.number} choisi`}`}>
        <SearchIcon />
        {chosen.number !== null && (
          <span className="row-figure">
            <span className="figure-unit">n°</span> <span className="figure-value">{chosen.number}</span>
          </span>
        )}
        {chosen.number !== null && <span className="row-dot">·</span>}
        <span className="row-name">{name}</span>
      </button>
      <button type="button" className="vote-clear" onClick={onClear} aria-label="Retirer le scrutin" title="Retirer le scrutin">
        <CloseIcon size={14} />
      </button>
    </div>
  )
}

type PicksProps = { state: FinderState; query: string; results: readonly VoteMatch[]; onPick: (vote: Vote) => void }

export function VotePicks({ state, query, results, onPick }: PicksProps) {
  switch (state.status) {
    case "idle":
      return null
    case "loading":
      return <p className="search-status">Chargement des scrutins…</p>
    case "failed":
      return <p className="search-status">Scrutins indisponibles.</p>
    case "ready":
      return (
        <>
          {query.trim() === "" && <h3 className="search-section-title">{majorsTitle(state.finder.votes)}</h3>}
          {query.trim() !== "" && results.length === 0 && <p className="search-status">Aucun scrutin trouvé.</p>}
          {results.map(result => (
            <VoteResult key={result.ref.id} result={result} labels={state.finder.labels} onSelect={onPick} />
          ))}
        </>
      )
  }
}
