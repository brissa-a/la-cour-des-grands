// On the computer the search floats at the stage's top right, and joins the deputy sheet, as its head, while one is open.
export type OpenSheet = { readonly name: string; readonly onClose: () => void }

export type SearchPlace = { readonly kind: "phone"; readonly inert: boolean } | { readonly kind: "floating"; readonly sheet: OpenSheet | null }

export type FieldButton = { readonly kind: "clear" } | { readonly kind: "close"; readonly label: string; readonly onClose: () => void } | null

export function placeholderOf(place: SearchPlace["kind"], addresses: boolean): string {
  if (place === "phone") return addresses ? "Député, adresse ou scrutin…" : "Député, commune ou scrutin…"
  return addresses ? "Député, commune ou adresse" : "Député ou commune"
}

// On the computer the votes have their own panel; the phone's search keeps them until its bottom sheet.
export function searchesVotes(place: SearchPlace["kind"]): boolean {
  return place === "phone"
}

export function searchLabel(place: SearchPlace["kind"], addresses: boolean): string {
  if (place === "phone") return addresses ? "Rechercher un député, une adresse ou un scrutin" : "Rechercher un député, une commune ou un scrutin"
  return addresses ? "Rechercher un député, une commune ou une adresse" : "Rechercher un député ou une commune"
}

export function resultsShown(place: SearchPlace["kind"], focused: boolean, query: string): boolean {
  return focused && (place === "phone" || query.trim() !== "")
}

export function fieldButton(place: SearchPlace, query: string): FieldButton {
  if (place.kind === "phone") return null
  if (place.sheet) return { kind: "close", label: `Fermer la fiche de ${place.sheet.name}`, onClose: place.sheet.onClose }
  return query === "" ? null : { kind: "clear" }
}

// Joined to the sheet, the search stands beside the stage, so the block and the open menus need not keep clear of it.
export function aboveStage(place: SearchPlace): boolean {
  return place.kind === "floating" && !place.sheet
}
