import { BESIDE, LEGEND_WIDTH, MARGIN } from "../layout/block.ts"

export type Side = "open" | "folded" | "yielded"

export type Room = { readonly sheetOpen: boolean; readonly crowded: boolean }

export type SideChange = { readonly side: Side; readonly closesSheet: boolean }

// From the approved mockup (v16): the votes panel and the deputy sheet are as wide, and a figure narrower than this beside its legend is too small to read.
export const PANEL_WIDTH = 380
const SHEET_WIDTH = 380
const NARROWEST_FIGURE = 320

export function figureRoom(viewport: number): number {
  return viewport - PANEL_WIDTH - SHEET_WIDTH - 2 * MARGIN.x - LEGEND_WIDTH - BESIDE
}

export const CROWDED = `(max-width: ${NARROWEST_FIGURE - figureRoom(0) - 1}px)`

export function besideSheet(side: Side, { sheetOpen, crowded }: Room): Side {
  if (sheetOpen && crowded) return side === "open" ? "yielded" : side
  return side === "yielded" ? "open" : side
}

export function unfolded({ sheetOpen, crowded }: Room): SideChange {
  return { side: "open", closesSheet: sheetOpen && crowded }
}

export type VotesAsked = { readonly kind: "bottom sheet"; readonly closesSheet: boolean } | { readonly kind: "panel"; readonly change: SideChange }

// On the phone the deputy sheet hides the bottom sheet whole, so the votes asked for can only show once it is closed.
export function votesAsked(phone: boolean, room: Room): VotesAsked {
  return phone ? { kind: "bottom sheet", closesSheet: room.sheetOpen } : { kind: "panel", change: unfolded(room) }
}

export function toggled(side: Side, room: Room): SideChange {
  return side === "open" ? { side: "folded", closesSheet: false } : unfolded(room)
}
