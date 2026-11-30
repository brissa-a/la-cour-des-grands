import { numberFormat } from "../profile/format.ts"
import type { FinderState } from "../votes/useVoteFinder.ts"
import type { VoteId } from "../votes/voteId.ts"
import type { Vote, VoteIndex } from "../votes/votes.ts"

// Official titles run to 340 characters; a row keeps about three lines of the panel.
const ROW_TITLE = 120

export function searchLabel(count: number | null): string {
  return count === null ? "Chercher un vote" : `Chercher parmi les ${numberFormat.format(count)} votes`
}

export function listNote(majors: number): string {
  return `Les ${numberFormat.format(majors)} votes majeurs, du plus récent au plus ancien`
}

export function searchStatus(status: FinderState["status"], query: string, hits: number): string | null {
  if (query.trim() === "") return null
  switch (status) {
    case "idle":
    case "loading":
      return "Chargement des votes…"
    case "failed":
      return "Les votes n'ont pas pu être chargés."
    case "ready":
      return hits === 0 ? "Aucun vote ne correspond. Essayez un numéro ou d'autres mots du titre." : null
  }
}

// A vote shown that the list of major votes lacks, picked in the search or read from a link, stays at hand for the visit, the latest first.
export function withFound(found: readonly Vote[], vote: Vote | null): readonly Vote[] {
  if (vote === null || vote.major || found.some(other => other.id === vote.id)) return found
  return [vote, ...found]
}

export function clipped(text: string, length: number = ROW_TITLE): string {
  if (text.length <= length) return text
  const space = text.lastIndexOf(" ", length)
  return `${text.slice(0, space === -1 ? length : space).replace(/[\s,;:.]+$/u, "")}…`
}

// The vote header names a vote the view shows, so the panel names only one kept but not shown.
export function namedVote(chosen: VoteId, shown: boolean, catalog: VoteIndex | null): Vote | null {
  if (shown) return null
  return catalog?.byId.get(chosen) ?? null
}
