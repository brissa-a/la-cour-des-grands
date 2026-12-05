import type { DeputyId } from "../data/deputyId.ts"
import type { Mark } from "../forms/form.ts"
import { vacantPoints } from "../forms/map.ts"
import type { FormName } from "../forms/registry.ts"
import type { Legend } from "../paint/paint.ts"
import type { ColoredPart, Places, Source } from "../sources/shapes.ts"
import { POSITION_COLORS } from "../sources/views.ts"
import { POSITIONS, type VotePosition } from "../votes/positions.ts"
import type { Tally } from "../votes/reading.ts"
import type { ReadVote } from "../votes/sources.ts"
import type { VoteKind } from "../votes/votes.ts"

export const ASSEMBLY_SEATS = 577

// Article 49 of the Constitution: a censure motion needs the absolute majority of the members of the Assembly.
export const CENSURE_THRESHOLD = Math.floor(ASSEMBLY_SEATS / 2) + 1

// `count` is the official count, `members` the deputies drawn: a deputy whose seat is unknown is counted but not drawn.
// `brief` names the value where room is short, as the figure's own labels do.
export type LegendValue = {
  readonly key: string
  readonly color: string
  readonly hollow: boolean
  readonly label: string
  readonly brief: string
  readonly count: number
  readonly members: readonly DeputyId[]
}

export type Unvoiced = { readonly label: string; readonly count: number; readonly members: readonly DeputyId[]; readonly parts: readonly [LegendValue, ...LegendValue[]] }

export type EmptySeats = { readonly count: number; readonly label: string }

export type RampLegend = Extract<Legend, { readonly kind: "ramp" }>

export type SideLegend =
  | { readonly kind: "values"; readonly values: readonly LegendValue[]; readonly emptySeats: EmptySeats | null }
  | { readonly kind: "vote"; readonly cast: readonly LegendValue[]; readonly unvoiced: Unvoiced | null; readonly caution: string }
  | { readonly kind: "ramp"; readonly legend: RampLegend; readonly ticks: readonly number[] }

export type SideLegendInputs = {
  readonly legend: Legend
  readonly vote: { readonly kind: VoteKind; readonly tally: Tally } | null
  readonly hollow: ReadonlySet<DeputyId>
  readonly vacancies: Vacancies
}

export type Vacancies = { readonly count: number; readonly of: "seats" | "constituencies" }

export const UNVOICED = "unvoiced"

const NO_VACANCIES: Vacancies = { count: 0, of: "seats" }

type Words = readonly [one: string, many: string]

type Ballot = "open" | "censure"

type Cast = Extract<VotePosition, "for" | "against" | "abstain">

const CAST_WORDS: Readonly<Record<Cast, Words>> = { for: ["pour", "pour"], against: ["contre", "contre"], abstain: ["abstention", "abstentions"] }

const CAST: Readonly<Record<Ballot, readonly Cast[]>> = { open: ["for", "against", "abstain"], censure: ["for"] }

const NOT_VOTING_WORDS: Words = ["non-votant (présidence ou ministre)", "non-votants (présidence ou ministres)"]

const NOT_VOTING_BRIEF: Words = ["non-votant", "non-votants"]

const ABSENT_WORDS: Readonly<Record<Ballot, Words>> = { open: ["absent", "absents"], censure: ["absent ou contre", "absents ou contre"] }

const EMPTY_WORDS: Readonly<Record<Vacancies["of"], Words>> = {
  seats: ["siège sans député", "sièges sans député"],
  constituencies: ["circonscription sans député", "circonscriptions sans député"],
}

const UNVOICED_WORDS: Readonly<Record<Ballot, Words>> = { open: ["n'a pas voté :", "n'ont pas voté :"], censure: ["n'a pas voté pour :", "n'ont pas voté pour :"] }

// Only the votes for a censure motion are recorded: a deputy against it is counted with the absents.
const ABSENT_POSITIONS: Readonly<Record<Ballot, readonly VotePosition[]>> = { open: ["absent"], censure: ["absent", "against", "abstain"] }

const CAUTION: Readonly<Record<Ballot, string>> = {
  open: "Ne pas voter ne veut pas dire être contre.",
  censure: `Une motion de censure est un vote pour renverser le Gouvernement. Elle doit réunir ${CENSURE_THRESHOLD} voix pour être adoptée. Seuls les votes pour sont comptés : ne pas voter peut vouloir dire être absent ou être opposé à la motion.`,
}

const TICKS_PER_SPAN = 6

export function sideLegendOf({ legend, vote, hollow, vacancies }: SideLegendInputs): SideLegend {
  switch (legend.kind) {
    case "ramp":
      return { kind: "ramp", legend, ticks: insideTicks(legend.min, legend.max) }
    case "swatches":
      return vote === null
        ? { kind: "values", values: legend.swatches.map(part => partValue(part, hollow)), emptySeats: vacancies.count > 0 ? { count: vacancies.count, label: wordFor(vacancies.count, EMPTY_WORDS[vacancies.of]) } : null }
        : voteLegend(legend.swatches, vote, hollow)
  }
}

export function insideTicks(min: number, max: number): number[] {
  const step = niceStep((max - min) / TICKS_PER_SPAN)
  const ticks: number[] = []
  for (let k = Math.floor(min / step) + 1; k * step < max; k++) ticks.push(Number((k * step).toPrecision(12)))
  return ticks
}

function niceStep(raw: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const scaled = raw / magnitude
  return magnitude * (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10)
}

function voteLegend(swatches: readonly ColoredPart[], { kind, tally }: { readonly kind: VoteKind; readonly tally: Tally }, hollow: ReadonlySet<DeputyId>): SideLegend {
  const ballot: Ballot = kind === "censure_motion" ? "censure" : "open"
  const value = (key: VotePosition, positions: readonly VotePosition[], words: Words, brief = words): LegendValue => {
    const members = swatches.filter(part => positions.some(p => p === part.key)).flatMap(part => part.members)
    const count = positions.reduce((sum, p) => sum + tally[p], 0)
    return { key, color: POSITION_COLORS[key], hollow: drawnHollow(members, hollow), label: wordFor(count, words), brief: wordFor(count, brief), count, members }
  }
  const unknown = swatches.filter(part => !POSITIONS.some(p => p === part.key)).map(part => partValue(part, hollow))
  const cast = [...CAST[ballot].map(position => value(position, [position], CAST_WORDS[position])), ...unknown]
  const [first, ...rest] = [value("not_voting", ["not_voting"], NOT_VOTING_WORDS, NOT_VOTING_BRIEF), value("absent", ABSENT_POSITIONS[ballot], ABSENT_WORDS[ballot])].filter(part => part.count > 0)
  if (first === undefined) return { kind: "vote", cast, unvoiced: null, caution: CAUTION[ballot] }
  const parts: Unvoiced["parts"] = [first, ...rest]
  const count = parts.reduce((sum, part) => sum + part.count, 0)
  return { kind: "vote", cast, unvoiced: { label: wordFor(count, UNVOICED_WORDS[ballot]), count, members: parts.flatMap(part => part.members), parts }, caution: CAUTION[ballot] }
}

function partValue(part: ColoredPart, hollow: ReadonlySet<DeputyId>): LegendValue {
  return {
    key: part.key,
    color: part.color,
    hollow: drawnHollow(part.members, hollow),
    label: part.title === part.label ? part.label : `${part.title} (${part.label})`,
    brief: part.label,
    count: part.members.length,
    members: part.members,
  }
}

function drawnHollow(members: readonly DeputyId[], hollow: ReadonlySet<DeputyId>): boolean {
  return members.length > 0 && members.every(id => hollow.has(id))
}

function wordFor(count: number, [one, many]: Words): string {
  return count > 1 ? many : one
}

export type Light = { readonly hovered: string | null; readonly pressed: string | null }

export const DARK: Light = { hovered: null, pressed: null }

export function litKey({ hovered, pressed }: Light): string | null {
  return pressed ?? hovered
}

export function pressedOn({ hovered, pressed }: Light, key: string): Light {
  return { hovered, pressed: pressed === key ? null : key }
}

export function membersLit(legend: SideLegend, key: string): readonly DeputyId[] {
  if (legend.kind === "vote" && key === UNVOICED) return legend.unvoiced?.members ?? []
  return valuesOf(legend).find(value => value.key === key)?.members ?? []
}

export function keyOfDeputy(legend: SideLegend, id: DeputyId): string | null {
  return valuesOf(legend).find(value => value.members.includes(id))?.key ?? null
}

function valuesOf(legend: SideLegend): readonly LegendValue[] {
  switch (legend.kind) {
    case "values":
      return legend.values
    case "vote":
      return [...legend.cast, ...(legend.unvoiced?.parts ?? [])]
    case "ramp":
      return []
  }
}

export function vacanciesOf(form: FormName, { emptySeats, places }: { readonly emptySeats: readonly unknown[]; readonly places: Places | null }): Vacancies {
  switch (form) {
    case "hemicycle":
      return { count: emptySeats.length, of: "seats" }
    case "map":
      return { count: places === null ? 0 : vacantPoints(places).length, of: "constituencies" }
    case "columns":
    case "halfRings":
      return NO_VACANCIES
  }
}

export function legendVoteOf(source: Source, vote: ReadVote | null): SideLegendInputs["vote"] {
  return source.kind === "vote" && vote ? { kind: vote.vote.kind, tally: vote.reading.tally } : null
}

export function drawnVacancies(marks: readonly Mark[]): Vacancies {
  for (const mark of marks) {
    if (mark.kind === "room") return { count: mark.empty.length, of: "seats" }
    if (mark.kind === "map") return { count: mark.empty.length, of: "constituencies" }
  }
  return NO_VACANCIES
}

// The figure lights what is pointed at in the vote's counts while the pointer is there, the legend's lit value otherwise.
export function highlightOf(found: ReadonlySet<DeputyId>, pointed: readonly DeputyId[] | null, legendLit: readonly DeputyId[] | null): ReadonlySet<DeputyId> {
  const lit = pointed ?? legendLit
  return lit === null ? found : new Set([...found, ...lit])
}

export type RampMark = { readonly id: DeputyId; readonly value: number; readonly at: number }

// Where a value sits along the scale, in percent of its width.
export function rampAt({ min, max }: RampLegend, value: number): number {
  return ((value - min) / (max - min || 1)) * 100
}

// The deputy previewed, or else the one chosen, is marked on the scale by its value.
export function rampMark(legend: RampLegend, focused: DeputyId | null, selected: DeputyId | null): RampMark | null {
  const id = focused ?? selected
  if (id === null) return null
  const value = legend.valueOf(id)
  return value === null ? null : { id, value, at: rampAt(legend, value) }
}
