import type { ConstituencyCode } from "../address/codes.ts"
import type { Atlas } from "../data/constituencyMap.ts"
import type { DeputyId } from "../data/deputyId.ts"
import type { Roster } from "../votes/roster.ts"
import type { Places } from "./shapes.ts"

export function holdersOn(voteRoster: Roster | null, today: ReadonlyMap<ConstituencyCode, { readonly id: DeputyId }>): Roster {
  return voteRoster ?? new Map(Array.from(today, ([code, deputy]) => [code, deputy.id]))
}

// A constituency held that day by a deputy drawn nowhere, its seat unknown, is not drawn as an empty one either.
export function placesOf(holders: Roster, drawn: readonly DeputyId[], atlas: Atlas): Places {
  const shown = new Set(drawn)
  return {
    codeOf: new Map([...holders].flatMap(([code, id]): [DeputyId, ConstituencyCode][] => (shown.has(id) ? [[id, code]] : []))),
    held: new Set(holders.keys()),
    atlas,
  }
}
