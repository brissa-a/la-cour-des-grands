import type { DeputyId } from "../data/deputyId.ts"

// On the computer the search floats at the stage's top right, and joins the deputy sheet, as its head, while one is open; on the phone it heads the bottom sheet.
export type OpenSheet = { readonly name: string; readonly onClose: () => void }

export type FigureLink = { readonly drawn: (id: DeputyId) => boolean; readonly onSee: () => void }

export type SearchPlace = { readonly kind: "phone"; readonly figure: FigureLink } | { readonly kind: "floating"; readonly sheet: OpenSheet | null }

export type FieldButton = { readonly kind: "clear" } | { readonly kind: "close"; readonly label: string; readonly onClose: () => void } | null

export function placeholderOf(place: SearchPlace["kind"], addresses: boolean): string {
  if (place === "phone") return addresses ? "Député, commune, adresse ou vote" : "Député, commune ou vote"
  return addresses ? "Député, commune ou adresse" : "Député ou commune"
}

// On the computer the votes have their own panel and its search.
export function searchesVotes(place: SearchPlace["kind"]): boolean {
  return place === "phone"
}

export function searchLabel(place: SearchPlace["kind"], addresses: boolean): string {
  if (place === "phone") return addresses ? "Rechercher un député, une commune, une adresse ou un vote" : "Rechercher un député, une commune ou un vote"
  return addresses ? "Rechercher un député, une commune ou une adresse" : "Rechercher un député ou une commune"
}

export function resultsShown(focused: boolean, query: string): boolean {
  return focused && query.trim() !== ""
}

export function fieldButton(place: SearchPlace, query: string): FieldButton {
  if (place.kind === "phone" || place.sheet === null) return query === "" ? null : { kind: "clear" }
  return { kind: "close", label: `Fermer la fiche de ${place.sheet.name}`, onClose: place.sheet.onClose }
}

// Joined to the sheet, the search stands beside the stage, so the block and the open menus need not keep clear of it.
export function aboveStage(place: SearchPlace): boolean {
  return place.kind === "floating" && !place.sheet
}

export type SeeOnFigure = { readonly label: string; readonly onSee: () => void }

// From the mockup (v16): on the phone the raised sheet hides the deputies the search lights, so it offers to go down and show those drawn.
export function seeOnFigure(place: SearchPlace, lit: readonly DeputyId[]): SeeOnFigure | null {
  if (place.kind === "floating") return null
  const count = lit.filter(place.figure.drawn).length
  if (count === 0) return null
  return { label: count === 1 ? "Voir ce député sur la figure ↑" : `Voir les ${count} sur la figure ↑`, onSee: place.figure.onSee }
}
