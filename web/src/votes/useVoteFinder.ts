import { useEffect, useState } from "react"
import { findVotes, type VoteFinder, type VoteMatch } from "./voteSearch.ts"

const MAX_RESULTS = 20
const DEBOUNCE_MS = 150

export type Loaded<T> = { readonly status: "idle" | "loading" | "failed" } | { readonly status: "ready"; readonly value: T }

export type FinderState = Loaded<VoteFinder>

export function useLoaded<T>(from: () => Promise<T>): { readonly state: Loaded<T>; readonly load: () => void } {
  const [state, setState] = useState<Loaded<T>>({ status: "idle" })
  const load = () => {
    if (state.status !== "idle" && state.status !== "failed") return
    setState({ status: "loading" })
    from().then(
      value => setState({ status: "ready", value }),
      (error: unknown) => {
        console.error(error)
        setState({ status: "failed" })
      },
    )
  }
  return { state, load }
}

export function useVoteFinder(finder: () => Promise<VoteFinder>): { readonly state: FinderState; readonly load: () => void } {
  return useLoaded(finder)
}

export function useVoteResults(state: FinderState, query: string): VoteMatch[] {
  const [results, setResults] = useState<VoteMatch[]>([])
  useEffect(() => {
    if (state.status !== "ready") return
    const timeout = setTimeout(() => setResults(findVotes(state.value, query).slice(0, MAX_RESULTS)), DEBOUNCE_MS)
    return () => clearTimeout(timeout)
  }, [state, query])
  return results
}
