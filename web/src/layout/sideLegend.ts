import type { DeputyId } from "../data/deputyId.ts"
import type { Mark } from "../forms/form.ts"
import type { Legend } from "../paint/paint.ts"
import type { ColoredPart } from "../sources/shapes.ts"
import { POSITION_COLORS } from "../sources/views.ts"
import { POSITIONS, type VotePosition } from "../votes/positions.ts"
import type { VoteKind } from "../votes/votes.ts"

export const ASSEMBLY_SEATS = 577

// Article 49 of the Constitution: a censure motion needs the absolute majority of the members of the Assembly.
export const CENSURE_THRESHOLD = Math.floor(ASSEMBLY_SEATS / 2) + 1

export type LegendValue = {
  readonly key: string
  readonly color: string
  readonly hollow: boolean
  readonly label: string
  readonly members: readonly DeputyId[]
}

export type Unvoiced = { readonly label: string; readonly members: readonly DeputyId[]; readonly parts: readonly [LegendValue, ...LegendValue[]] }

export type RampLegend = Extract<Legend, { readonly kind: "ramp" }>

export type SideLegend =
  | { readonly kind: "values"; readonly values: readonly LegendValue[]; readonly emptySeats: number }
  | { readonly kind: "vote"; readonly cast: readonly LegendValue[]; readonly unvoiced: Unvoiced | null; readonly caution: string }
  | { readonly kind: "ramp"; readonly legend: RampLegend; readonly ticks: readonly number[] }

export type SideLegendInputs = {
  readonly legend: Legend
  readonly vote: VoteKind | null
  readonly hollow: ReadonlySet<DeputyId>
  readonly emptySeats: number
}

export const UNVOICED = "unvoiced"

type Words = readonly [one: string, many: string]

type Ballot = "open" | "censure"

type Cast = Extract<VotePosition, "for" | "against" | "abstain">

const CAST_WORDS: Readonly<Record<Cast, Words>> = { for: ["pour", "pour"], against: ["contre", "contre"], abstain: ["abstention", "abstentions"] }

const CAST: Readonly<Record<Ballot, readonly Cast[]>> = { open: ["for", "against", "abstain"], censure: ["for"] }

const NOT_VOTING_WORDS: Words = ["non-votant (présidence ou ministre)", "non-votants (présidence ou ministres)"]

const ABSENT_WORDS: Readonly<Record<Ballot, Words>> = { open: ["absent", "absents"], censure: ["absent ou contre", "absents ou contre"] }

const UNVOICED_WORDS: Readonly<Record<Ballot, Words>> = { open: ["n'a pas voté :", "n'ont pas voté :"], censure: ["n'a pas voté pour :", "n'ont pas voté pour :"] }

// Only the votes for a censure motion are recorded: a deputy against it is counted with the absents.
const ABSENT_POSITIONS: Readonly<Record<Ballot, readonly VotePosition[]>> = { open: ["absent"], censure: ["absent", "against", "abstain"] }

const CAUTION: Readonly<Record<Ballot, string>> = {
  open: "Ne pas voter ne veut pas dire être contre.",
  censure: `Une motion de censure est un vote pour renverser le Gouvernement. Elle doit réunir ${CENSURE_THRESHOLD} voix pour être adoptée. Seuls les votes pour sont comptés : ne pas voter peut vouloir dire être absent ou être opposé à la motion.`,
}

const TICKS_PER_SPAN = 6

export function sideLegendOf({ legend, vote, hollow, emptySeats }: SideLegendInputs): SideLegend {
  switch (legend.kind) {
    case "ramp":
      return { kind: "ramp", legend, ticks: insideTicks(legend.min, legend.max) }
    case "swatches":
      return vote === null ? { kind: "values", values: legend.swatches.map(part => partValue(part, hollow)), emptySeats } : voteLegend(legend.swatches, vote, hollow)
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

function voteLegend(swatches: readonly ColoredPart[], kind: VoteKind, hollow: ReadonlySet<DeputyId>): SideLegend {
  const ballot: Ballot = kind === "censure_motion" ? "censure" : "open"
  const membersOf = (positions: readonly VotePosition[]) => swatches.filter(part => positions.some(p => p === part.key)).flatMap(part => part.members)
  const value = (key: VotePosition, members: readonly DeputyId[], words: Words): LegendValue => ({
    key,
    color: POSITION_COLORS[key],
    hollow: drawnHollow(members, hollow),
    label: wordFor(members.length, words),
    members,
  })
  const unknown = swatches.filter(part => !POSITIONS.some(p => p === part.key)).map(part => partValue(part, hollow))
  const cast = [...CAST[ballot].map(position => value(position, membersOf([position]), CAST_WORDS[position])), ...unknown]
  const [first, ...rest] = [value("not_voting", membersOf(["not_voting"]), NOT_VOTING_WORDS), value("absent", membersOf(ABSENT_POSITIONS[ballot]), ABSENT_WORDS[ballot])].filter(
    part => part.members.length > 0,
  )
  if (first === undefined) return { kind: "vote", cast, unvoiced: null, caution: CAUTION[ballot] }
  const parts: Unvoiced["parts"] = [first, ...rest]
  const members = parts.flatMap(part => part.members)
  return { kind: "vote", cast, unvoiced: { label: wordFor(members.length, UNVOICED_WORDS[ballot]), members, parts }, caution: CAUTION[ballot] }
}

function partValue(part: ColoredPart, hollow: ReadonlySet<DeputyId>): LegendValue {
  return {
    key: part.key,
    color: part.color,
    hollow: drawnHollow(part.members, hollow),
    label: part.title === part.label ? part.label : `${part.title} (${part.label})`,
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

export function drawnEmptySeats(marks: readonly Mark[]): number {
  return marks.reduce((count, mark) => (mark.kind === "room" ? count + mark.empty.length : count), 0)
}
