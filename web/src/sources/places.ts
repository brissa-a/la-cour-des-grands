import type { ConstituencyCode } from "../address/codes.ts"
import type { Atlas } from "../data/constituencyMap.ts"
import type { DeputyId } from "../data/deputyId.ts"
import type { Places } from "./shapes.ts"

// A constituency held that day by a deputy drawn nowhere, its seat unknown, is not drawn as an empty one either.
export function placesOf(holders: ReadonlyMap<ConstituencyCode, DeputyId>, drawn: readonly DeputyId[], atlas: Atlas): Places {
  const shown = new Set(drawn)
  return {
    codeOf: new Map([...holders].flatMap(([code, id]): [DeputyId, ConstituencyCode][] => (shown.has(id) ? [[id, code]] : []))),
    held: new Set(holders.keys()),
    atlas,
  }
}
