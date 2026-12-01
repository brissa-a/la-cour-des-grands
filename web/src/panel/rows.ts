import type { ColorableFeature, FeatureKey } from "../data/features.ts"
import { FORMS, layoutsOf, picksOf, type FormName, type LayoutChoice } from "../forms/registry.ts"
import type { Glyph } from "../glyph/glyph.ts"
import { coloringsOf, PAINTS, type ColorChoice } from "../paint/registry.ts"
import { numberFormat } from "../profile/format.ts"
import { MISSING, sourceKey, VOTE, type Data, type Numbers, type Part, type Positional, type Reading, type Source, type VoteSource } from "../sources/shapes.ts"
import { partNoun } from "../sources/views.ts"
import type { View } from "../view/view.ts"
import type { ReadVote } from "../votes/sources.ts"
import type { VoteId } from "../votes/voteId.ts"

export type Channel = "color" | "layout"

type OfferBase = { readonly label: string; readonly glyph: Glyph }

export type ColorOffer = OfferBase & { readonly channel: "color"; readonly choice: ColorChoice }

export type LayoutOffer = OfferBase & { readonly channel: "layout"; readonly choice: LayoutChoice }

export type Offer = ColorOffer | LayoutOffer

export type RowKey = string & { readonly __brand: "RowKey" }

export type ChoiceKey = string & { readonly __brand: "ChoiceKey" }

export type Figure = { readonly value: string; readonly unit: string }

export type ChosenVote = { readonly number: number | null }

type RowBase = { readonly key: RowKey; readonly name: string; readonly color: readonly ColorOffer[]; readonly layout: readonly LayoutOffer[] }

export type FeatureRow = RowBase & { readonly kind: "feature"; readonly source: Exclude<Source, VoteSource>; readonly figures: readonly Figure[] }

export type VoteRow = RowBase & { readonly kind: "vote"; readonly source: VoteSource; readonly chosen: ChosenVote | null; readonly figures: readonly Figure[] }

export type Row = FeatureRow | VoteRow

export type RowInputs = {
  readonly features: readonly ColorableFeature[]
  readonly order: readonly FeatureKey[]
  readonly reading: (source: Source) => Reading | null
  readonly chosen: ChosenVote | null
  readonly votes: number | null
  readonly positions: readonly Positional[]
}

const LISTED_PARTS = 3

export function panelRows({ features, order, reading, chosen, votes, positions }: RowInputs): Row[] {
  const listed = order.flatMap(key => features.filter(feature => feature.key === key))
  const sources = [...listed, ...features.filter(feature => !order.includes(feature.key)), ...positions]
  const featureRows = sources.map(
    (source): FeatureRow => ({
      kind: "feature",
      source,
      key: rowKey(source),
      name: nameOf(source),
      figures: figuresOf(source, reading(source)),
      color: colorOffers(source),
      layout: layoutOffers(source),
    }),
  )
  const voteRow: VoteRow = {
    kind: "vote",
    source: VOTE,
    key: rowKey(VOTE),
    name: nameOf(VOTE),
    chosen,
    figures: chosen === null && votes !== null ? [measure(votes, "scrutins")] : [],
    color: colorOffers(VOTE),
    layout: layoutOffers(VOTE),
  }
  return [...featureRows, voteRow]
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

export function choiceKey(choice: ColorChoice | LayoutChoice): ChoiceKey {
  const key = "of" in choice ? JSON.stringify([choice.paint, sourceKey(choice.of)]) : JSON.stringify([choice.form, ...picksOf(choice).map(sourceKey)])
  // oxlint-disable-next-line typescript/consistent-type-assertions -- brand constructor: the paint or form with the keys of the sources it reads names one choice
  return key as ChoiceKey
}

export function pressed(view: View, offer: Offer): boolean {
  return choiceKey(offer.choice) === choiceKey(view[offer.channel])
}

function colorOffers(source: Source): ColorOffer[] {
  return coloringsOf(source).map(choice => ({ channel: "color", choice, label: PAINTS[choice.paint].label, glyph: PAINTS[choice.paint].glyph }))
}

function layoutOffers(source: Source): LayoutOffer[] {
  return layoutsOf(source).map(choice => ({ channel: "layout", choice, label: FORMS[choice.form].label, glyph: FORMS[choice.form].glyph }))
}

function figuresOf(source: Exclude<Source, VoteSource>, reading: Reading | null): Figure[] {
  const data: Partial<Data> = reading?.data ?? {}
  switch (source.kind) {
    case "category":
      return data.nominal ? partFigures(data.nominal.parts, partNoun(source.key)) : []
    case "number":
      return data.numbers ? rangeFigures(data.numbers) : []
    case "seat":
      return data.seats ? [measure(data.seats.seatOf.size + data.seats.empty.length, "sièges")] : []
    case "place":
      return data.places ? [measure(data.places.atlas.labels.size, "circonscriptions")] : []
  }
}

function partFigures(parts: readonly Part[], noun: string): Figure[] {
  const given = parts.filter(part => part.key !== MISSING)
  if (given.length <= LISTED_PARTS) return given.map(part => measure(part.members.length, part.label))
  return [measure(given.length, noun)]
}

function rangeFigures({ drawn, valueOf, unit }: Numbers): Figure[] {
  const values = drawn.flatMap(id => valueOf(id) ?? [])
  if (values.length === 0) return []
  const min = numberFormat.format(Math.min(...values))
  const max = numberFormat.format(Math.max(...values))
  return [{ value: min === max ? min : `${min}–${max}`, unit }]
}

function measure(count: number, unit: string): Figure {
  return { value: numberFormat.format(count), unit }
}
