import type { ColorableFeature, FeatureKey } from "../data/features.ts"
import { layoutsOf, type FormName, type LayoutChoice } from "../forms/registry.ts"
import { coloringsOf, type ColorChoice } from "../paint/registry.ts"
import { sourceKey, VOTE, type Positional, type Source } from "../sources/shapes.ts"
import type { ReadVote } from "../votes/sources.ts"
import type { VoteId } from "../votes/voteId.ts"

export type Channel = "color" | "layout"

export type ColorOffer = { readonly channel: "color"; readonly choice: ColorChoice }

export type LayoutOffer = { readonly channel: "layout"; readonly choice: LayoutChoice }

export type Offer = ColorOffer | LayoutOffer

export type RowKey = string & { readonly __brand: "RowKey" }

export type ChosenVote = { readonly number: number | null }

export type Row = { readonly key: RowKey; readonly source: Source; readonly color: readonly ColorOffer[]; readonly layout: readonly LayoutOffer[] }

export type RowInputs = {
  readonly features: readonly ColorableFeature[]
  readonly order: readonly FeatureKey[]
  readonly positions: readonly Positional[]
}

export function offerRows({ features, order, positions }: RowInputs): Row[] {
  const listed = order.flatMap(key => features.filter(feature => feature.key === key))
  const sources: readonly Source[] = [...listed, ...features.filter(feature => !order.includes(feature.key)), ...positions, VOTE]
  return sources.map(source => ({ key: rowKey(source), source, color: colorOffers(source), layout: layoutOffers(source) }))
}

function nameOf(source: Source): string {
  switch (source.kind) {
    case "category":
    case "number":
      return source.title
    case "seat":
      return "Siège"
    case "place":
      return "Circonscription"
    case "vote":
      return "Vote sur un scrutin"
  }
}

export function subjectOf(source: Source, chosen: ChosenVote | null): string {
  return source.kind === "vote" && chosen !== null && chosen.number !== null ? `Vote n° ${chosen.number}` : nameOf(source)
}

export function chosenOf(vote: VoteId | null, read: ReadVote | null): ChosenVote | null {
  if (vote === null) return null
  return { number: read !== null && read.vote.id === vote ? read.vote.number : null }
}

const LAYOUT_PHRASES: { readonly [F in FormName]: string } = { hemicycle: "en hémicycle", columns: "en colonnes", halfRings: "en demi-anneaux", map: "sur la carte" }

export function layoutPhrase(form: FormName): string {
  return LAYOUT_PHRASES[form]
}

export function rowKey(source: Source): RowKey {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- brand constructor: a row shows one source, and source keys are unique among sources
  return sourceKey(source) as RowKey
}

function colorOffers(source: Source): ColorOffer[] {
  return coloringsOf(source).map(choice => ({ channel: "color", choice }))
}

function layoutOffers(source: Source): LayoutOffer[] {
  return layoutsOf(source).map(choice => ({ channel: "layout", choice }))
}
