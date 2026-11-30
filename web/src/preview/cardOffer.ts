import type { Direction } from "./neighbours.ts"
import type { Via } from "./previewStore.ts"

export type Opens = { readonly kind: "panel"; readonly onStep: (direction: Direction) => void } | { readonly kind: "site" }

export type CardOffer =
  | { readonly kind: "hint"; readonly text: string }
  | { readonly kind: "site"; readonly text: string }
  | { readonly kind: "steps"; readonly text: string; readonly onStep: (direction: Direction) => void }
  | null

const HINTS: Readonly<Record<Opens["kind"], string>> = {
  panel: "Cliquer pour ouvrir la fiche",
  site: "Cliquer pour voir sa fiche sur le site ↗",
}

export function cardOffer(via: Via, hint: boolean, opens: Opens): CardOffer {
  if (via === "hover") return hint ? { kind: "hint", text: HINTS[opens.kind] } : null
  return opens.kind === "panel"
    ? { kind: "steps", text: "Voir la fiche ›", onStep: opens.onStep }
    : { kind: "site", text: "Voir sa fiche sur le site ↗" }
}
