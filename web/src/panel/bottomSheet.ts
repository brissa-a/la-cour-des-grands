import type { DeputyId } from "../data/deputyId.ts"
import type { Card } from "../preview/previewStore.ts"

export type SheetEvent = "search" | "handle" | "vote asked" | "vote picked" | "figure" | "deputy" | "escape"

// From the mockup (v16): the phone's sheet rises over the figure to search or to pick a vote, and goes down once the figure is to be seen.
export function raisedAfter(raised: boolean, event: SheetEvent): boolean {
  switch (event) {
    case "search":
    case "vote asked":
      return true
    case "handle":
      return !raised
    case "vote picked":
    case "figure":
    case "deputy":
    case "escape":
      return false
  }
}

export function readerOf(card: Card | null, raised: boolean): DeputyId | null {
  return card !== null && card.visible && !raised ? card.id : null
}

export type EscapeContext = { readonly inSearch: "typed" | "empty" | null } & (
  | { readonly screen: "phone"; readonly raised: boolean }
  | { readonly screen: "computer"; readonly cardShown: boolean }
)

export type EscapeAction = "none" | "lower sheet" | "dismiss card" | "close deputy"

// Typed text is the browser's to clear first, as in the mockup.
export function escapeAction(context: EscapeContext): EscapeAction {
  if (context.inSearch === "typed") return "none"
  switch (context.screen) {
    case "phone":
      if (context.raised) return "lower sheet"
      return context.inSearch === null ? "close deputy" : "none"
    case "computer":
      if (context.inSearch !== null) return "none"
      return context.cardShown ? "dismiss card" : "close deputy"
  }
}
