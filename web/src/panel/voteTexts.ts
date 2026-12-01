import { UNDRAWN_REASONS, type UndrawnReason, type Unplaced } from "../votes/sitting.ts"

const UNDRAWN_TEXTS: Readonly<Record<UndrawnReason, string>> = {
  vacant: "circonscription vacante aujourd'hui, siège inconnu",
  unseated: "siège pas encore attribué",
  unseatedSuccessor: "siège du successeur pas encore attribué",
}

export function undrawnNotes(unplaced: Unplaced): readonly string[] {
  return UNDRAWN_REASONS.flatMap(reason => {
    const count = unplaced[reason]
    return count > 0 ? [`${count} non dessiné${count > 1 ? "s" : ""} · ${UNDRAWN_TEXTS[reason]}`] : []
  })
}
