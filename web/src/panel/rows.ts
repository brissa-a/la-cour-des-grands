import type { ColorableFeature, FeatureKey } from "../data/features.ts"
import type { Screen } from "../forms/form.ts"
import { FORMS, layoutsOf, picksOf, type FormName, type FormsFor, type LayoutChoice } from "../forms/registry.ts"
import type { Glyph } from "../glyph/glyph.ts"
import { coloringsOf, PAINTS, type ColorChoice } from "../paint/registry.ts"
import { numberFormat } from "../profile/format.ts"
import { MISSING, sourceKey, VOTE, type Data, type Numbers, type Part, type Positional, type Reading, type Shape, type Source, type SourceKind, type VoteSource } from "../sources/shapes.ts"
import { partNoun } from "../sources/views.ts"
import { HEMICYCLE, mainOf, readsVote, type View } from "../view/view.ts"
import type { ReadVote } from "../votes/sources.ts"
import type { VoteId } from "../votes/voteId.ts"

export type Channel = "color" | "layout"

export const CHANNELS: readonly Channel[] = ["color", "layout"]

const WAITS_FOR_SCRUTIN = "Choisissez d'abord un scrutin"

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
  readonly screen: Screen
  readonly positions: readonly Positional[]
}

const LISTED_PARTS = 3

const ELIDED = /^[aeiouyàâäéèêëîïôöùûüÿæœ]/iu

const CHANNEL_WORDS: Readonly<Record<Channel, string>> = { color: "couleur", layout: "disposition" }

// The phone keeps the forms it offered before the half circle opened to features, until its bottom sheet replaces the old panel.
export const PHONE_LAYOUTS: { readonly [K in SourceKind]: readonly FormsFor<K>[] } = {
  category: ["columns"],
  number: ["columns"],
  vote: ["columns", "halfRings"],
  seat: ["hemicycle"],
  place: [],
}

// A link may ask the phone for a layout it does not offer yet: it draws the first one it offers for the same source, else the hemicycle.
export function drawnOn(view: View, screen: Screen): View {
  const main = view.layout.picks.main
  const phoneForms: readonly FormName[] = PHONE_LAYOUTS[main.kind]
  if (screen === "desktop" || phoneForms.includes(view.layout.form)) return view
  const offered = layoutsOf(main).find(choice => phoneForms.includes(choice.form))
  return { ...view, layout: offered === undefined || readsVote(offered) ? HEMICYCLE : offered }
}

export function panelRows({ features, order, reading, chosen, votes, screen, positions }: RowInputs): Row[] {
  const listed = order.flatMap(key => features.filter(feature => feature.key === key))
  const shownPositions = positions.filter(source => screen === "desktop" || PHONE_LAYOUTS[source.kind].length > 0)
  const sources = [...listed, ...features.filter(feature => !order.includes(feature.key)), ...shownPositions]
  const featureRows = sources.map(
    (source): FeatureRow => ({
      kind: "feature",
      source,
      key: rowKey(source),
      name: nameOf(source),
      figures: figuresOf(source, reading(source)),
      color: colorOffers(source),
      layout: layoutOffers(source, screen),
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
    layout: layoutOffers(VOTE, screen),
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

export function greyedReason(row: Row): string | null {
  switch (row.kind) {
    case "feature":
      return null
    case "vote":
      return row.chosen === null ? WAITS_FOR_SCRUTIN : null
  }
}

export function rowSubject(row: Row): string {
  return row.kind === "vote" ? subjectOf(VOTE, row.chosen) : row.name
}

const LAYOUT_PHRASES: { readonly [F in FormName]: string } = { hemicycle: "en hémicycle", columns: "en colonnes", halfRings: "en demi-anneaux", map: "sur la carte" }

export function layoutPhrase(form: FormName): string {
  return LAYOUT_PHRASES[form]
}

export function offerLabel(row: Row, offer: Offer): string {
  switch (offer.channel) {
    case "color":
      return `${rowSubject(row)} en couleur · ${offer.label}`
    case "layout":
      return `${rowSubject(row)} ${layoutPhrase(offer.choice.form)}`
  }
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

export function holds(view: View, row: Row): Channel[] {
  return CHANNELS.filter(channel => rowKey(mainOf(view[channel])) === row.key)
}

export function unfoldedRow(view: View): RowKey {
  return rowKey(view.layout.picks.main)
}

export function replaces(view: View, offer: Offer, chosen: ChosenVote | null): string | null {
  const holder = mainOf(view[offer.channel])
  if (rowKey(holder) === rowKey(mainOf(offer.choice))) return null
  return `Remplace ${subjectOf(holder, chosen)} en ${CHANNEL_WORDS[offer.channel]}`
}

export function rowTip(view: View, row: Row, offer: Offer, chosen: ChosenVote | null): string | null {
  return greyedReason(row) ?? replaces(view, offer, chosen)
}

export function rowHint(view: View, row: Row, reading: (source: Source) => Reading | null): string | null {
  if (unfoldedRow(view) !== row.key) return null
  return layoutHint(view.layout, reading(view.layout.picks.main))
}

export function layoutHint(choice: LayoutChoice, reading: Reading | null): string | null {
  if (reading === null) return null
  const data: Partial<Data> = reading.data
  const shapes: readonly Shape[] = FORMS[choice.form].slots.main
  for (const shape of shapes) {
    const hint = hintOf(shape, data)
    if (hint !== undefined) return hint
  }
  return null
}

const HINTS: { readonly [S in Shape]: (input: Data[S]) => string | null } = {
  nominal: ({ parts }) => fromTo(parts),
  ordinal: ({ parts }) => fromTo(parts),
  turnout: ({ present }) => fromTo(present),
  numbers: () => null,
  seats: () => "Chaque député à sa place",
  places: () => "Chaque député dans sa circonscription",
}

function hintOf<S extends Shape>(shape: S, data: Partial<Pick<Data, S>>): string | null | undefined {
  const input = data[shape]
  return input === undefined ? undefined : HINTS[shape](input)
}

function fromTo(parts: readonly Part[]): string | null {
  const [first, ...rest] = parts.filter(part => part.key !== MISSING)
  if (first === undefined) return null
  const last = rest.at(-1)
  return last === undefined ? first.label : `${ELIDED.test(first.label) ? "d'" : "de "}${first.label} à ${last.label}`
}

function colorOffers(source: Source): ColorOffer[] {
  return coloringsOf(source).map(choice => ({ channel: "color", choice, label: PAINTS[choice.paint].label, glyph: PAINTS[choice.paint].glyph }))
}

function layoutOffers(source: Source, screen: Screen): LayoutOffer[] {
  const phoneForms: readonly FormName[] = PHONE_LAYOUTS[source.kind]
  return layoutsOf(source)
    .filter(choice => screen === "desktop" || phoneForms.includes(choice.form))
    .map(choice => ({ channel: "layout", choice, label: FORMS[choice.form].label, glyph: FORMS[choice.form].glyph }))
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
