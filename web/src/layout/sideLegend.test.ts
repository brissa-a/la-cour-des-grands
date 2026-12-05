import assert from "node:assert/strict"
import { test } from "node:test"
import { deputyId, type DeputyId } from "../data/deputyId.ts"
import { parseViewBox } from "../data/viewBox.ts"
import type { Mark } from "../forms/form.ts"
import type { MapLayout } from "../forms/mapLayout.ts"
import type { Legend } from "../paint/paint.ts"
import { seatsOf } from "../sources/seats.ts"
import { MISSING, NOT_GIVEN, type ColoredPart } from "../sources/shapes.ts"
import { POSITION_COLORS } from "../sources/views.ts"
import type { VotePosition } from "../votes/positions.ts"
import type { Tally } from "../votes/reading.ts"
import type { VoteKind } from "../votes/votes.ts"
import {
  CENSURE_THRESHOLD,
  DARK,
  drawnVacancies,
  highlightOf,
  insideTicks,
  keyOfDeputy,
  litKey,
  membersLit,
  pressedOn,
  rampAt,
  rampMark,
  sideLegendOf,
  UNVOICED,
  vacanciesOf,
  type LegendValue,
  type RampLegend,
  type SideLegend,
  type Vacancies,
  type Unvoiced,
} from "./sideLegend.ts"

const ids = (prefix: string, count: number): DeputyId[] => Array.from({ length: count }, (_, i) => deputyId(`${prefix}${i}`))

const part = (key: string, members: readonly DeputyId[], label = key, title = label): ColoredPart => ({ key, label, title, caption: null, color: `#${key}`, members })

const swatches = (...parts: readonly ColoredPart[]): Legend => ({ kind: "swatches", title: "t", swatches: parts, keyOf: () => MISSING })

const position = (key: VotePosition, members: readonly DeputyId[]) => part(key, members)

const counted = (parts: readonly ColoredPart[], key: VotePosition) => parts.filter(p => p.key === key).reduce((count, p) => count + p.members.length, 0)

const drawnTally = (parts: readonly ColoredPart[]): Tally => ({
  for: counted(parts, "for"),
  against: counted(parts, "against"),
  abstain: counted(parts, "abstain"),
  not_voting: counted(parts, "not_voting"),
  absent: counted(parts, "absent"),
})

const voted = (kind: VoteKind, ...parts: readonly ColoredPart[]) => ({ legend: swatches(...parts), vote: { kind, tally: drawnTally(parts) } })

const AGE: RampLegend = { kind: "ramp", title: "Âge", unit: "ans", gradient: ["#fff", "#000"], min: 25, max: 85, mean: 52, ticks: [], missing: 0, valueOf: () => null }

const NONE: ReadonlySet<DeputyId> = new Set()

const said = (values: readonly LegendValue[]) => values.map(value => `${value.members.length} ${value.label}`)

const voteOf = (legend: SideLegend) => (legend.kind === "vote" ? legend : assert.fail(`a ${legend.kind} legend`))

const unvoicedOf = (legend: SideLegend) => voteOf(legend).unvoiced ?? assert.fail("everyone voted")

const valuesOf = (legend: SideLegend) => (legend.kind === "values" ? legend : assert.fail(`a ${legend.kind} legend`))

const FOR = ids("for", 3)
const AGAINST = ids("against", 2)
const NOT_VOTING = ids("chair", 2)
const ABSENT = ids("away", 4)

export const impossible: readonly (Unvoiced | SideLegend)[] = [
  // @ts-expect-error "n'ont pas voté" always says who: the non-voting or the absent
  { label: "n'ont pas voté :", count: 0, members: [], parts: [] },
  // @ts-expect-error a ramp carries no values to light
  { kind: "ramp", legend: AGE, ticks: [], values: [] },
  // @ts-expect-error a ramp says no empty seats
  { kind: "ramp", legend: AGE, ticks: [], emptySeats: null },
  // @ts-expect-error the empty seats are said only beside the values of a feature, never under a vote
  { kind: "vote", cast: [], unvoiced: null, caution: "", emptySeats: { count: 3, label: "sièges sans député" } },
]

test("each value comes with its count, a group under its full name followed by its short one, a value without a short name under its name alone", () => {
  const legend = valuesOf(sideLegendOf({ legend: swatches(part("soc", FOR, "SOC", "Socialistes et apparentés"), part("m", AGAINST, "M.")), vote: null, hollow: NONE, vacancies: { count: 0, of: "seats" } }))
  assert.deepEqual(said(legend.values), ["3 Socialistes et apparentés (SOC)", "2 M."])
  assert.deepEqual(
    legend.values.map(value => value.color),
    ["#soc", "#m"],
  )
})

test("the empty seats or constituencies drawn are counted beside the values of a feature, one in the singular, none without a line", () => {
  const empty = (count: number, of: Vacancies["of"]) => valuesOf(sideLegendOf({ legend: swatches(part("soc", FOR)), vote: null, hollow: NONE, vacancies: { count, of } })).emptySeats
  assert.deepEqual(empty(8, "seats"), { count: 8, label: "sièges sans député" })
  assert.deepEqual(empty(2, "seats"), { count: 2, label: "sièges sans député" })
  assert.deepEqual(empty(1, "seats"), { count: 1, label: "siège sans député" })
  assert.equal(empty(0, "seats"), null)
  assert.deepEqual(empty(3, "constituencies"), { count: 3, label: "circonscriptions sans député" })
  assert.deepEqual(empty(1, "constituencies"), { count: 1, label: "circonscription sans député" })
})

test("a vote is told by its official counts, a deputy who voted but is not drawn counted with the others and lighting nobody", () => {
  const parts = [position("for", FOR), position("absent", ABSENT)]
  const tally: Tally = { for: 289, against: 0, abstain: 1, not_voting: 2, absent: 4 }
  const legend = voteOf(sideLegendOf({ legend: swatches(...parts), vote: { kind: "censure_motion", tally }, hollow: NONE, vacancies: { count: 0, of: "seats" } }))
  assert.deepEqual(
    legend.cast.map(value => [value.count, value.label, value.members]),
    [[289, "pour", FOR]],
  )
  const unvoiced = unvoicedOf(legend)
  assert.deepEqual([unvoiced.count, unvoiced.label, unvoiced.members], [7, "n'ont pas voté pour :", ABSENT])
  assert.deepEqual(
    unvoiced.parts.map(value => [value.count, value.label, value.members]),
    [
      [2, "non-votants (présidence ou ministres)", []],
      [5, "absents ou contre", ABSENT],
    ],
  )
  const one = voteOf(sideLegendOf({ legend: swatches(), vote: { kind: "ordinary", tally: { for: 1, against: 0, abstain: 0, not_voting: 0, absent: 1 } }, hollow: NONE, vacancies: { count: 0, of: "seats" } }))
  assert.deepEqual(
    one.cast.map(value => [value.count, value.label]),
    [
      [1, "pour"],
      [0, "contre"],
      [0, "abstention"],
    ],
  )
  assert.deepEqual([unvoicedOf(one).count, unvoicedOf(one).label], [1, "n'a pas voté :"])
})

test("an ordinary vote always says for, against and abstentions, even when nobody cast them, then who did not vote: the non-voting before the absent", () => {
  const legend = voteOf(sideLegendOf({ ...voted("solemn", position("against", AGAINST), position("not_voting", NOT_VOTING), position("absent", ABSENT)), hollow: NONE, vacancies: { count: 8, of: "seats" } }))
  assert.deepEqual(said(legend.cast), ["0 pour", "2 contre", "0 abstention"])
  assert.deepEqual(
    legend.cast.map(value => value.color),
    [POSITION_COLORS.for, POSITION_COLORS.against, POSITION_COLORS.abstain],
  )
  const unvoiced = legend.unvoiced ?? assert.fail("some did not vote")
  assert.equal(`${unvoiced.members.length} ${unvoiced.label}`, "6 n'ont pas voté :")
  assert.deepEqual(unvoiced.members, [...NOT_VOTING, ...ABSENT])
  assert.deepEqual(said(unvoiced.parts), ["2 non-votants (présidence ou ministres)", "4 absents"])
  assert.equal(legend.caution, "Ne pas voter ne veut pas dire être contre.")
})

test("one deputy is said in the singular, two in the plural", () => {
  const one = ids("one", 1)
  const legend = voteOf(sideLegendOf({ ...voted("ordinary", position("for", one), position("abstain", one), position("absent", one)), hollow: NONE, vacancies: { count: 0, of: "seats" } }))
  assert.deepEqual(said(legend.cast), ["1 pour", "0 contre", "1 abstention"])
  assert.equal(unvoicedOf(legend).label, "n'a pas voté :")
  assert.deepEqual(said(unvoicedOf(legend).parts), ["1 absent"])
  const two = voteOf(sideLegendOf({ ...voted("ordinary", position("abstain", ids("a", 2)), position("not_voting", ids("n", 1))), hollow: NONE, vacancies: { count: 0, of: "seats" } }))
  assert.deepEqual(said(two.cast), ["0 pour", "0 contre", "2 abstentions"])
  assert.deepEqual(said(unvoicedOf(two).parts), ["1 non-votant (présidence ou ministre)"])
})

test("on a censure motion only the votes for count: the deputies against it are told with the absents, and the note gives the 289 votes it needs", () => {
  const abstaining = ids("abstain", 1)
  const legend = voteOf(
    sideLegendOf({ ...voted("censure_motion", position("for", FOR), position("against", AGAINST), position("abstain", abstaining), position("not_voting", NOT_VOTING), position("absent", ABSENT)), hollow: NONE, vacancies: { count: 0, of: "seats" } }),
  )
  assert.deepEqual(said(legend.cast), ["3 pour"])
  assert.equal(unvoicedOf(legend).label, "n'ont pas voté pour :")
  assert.deepEqual(said(unvoicedOf(legend).parts), ["2 non-votants (présidence ou ministres)", "7 absents ou contre"])
  assert.match(legend.caution, /^Une motion de censure est un vote pour renverser le Gouvernement\. Elle doit réunir 289 voix pour être adoptée\./)
  assert.equal(CENSURE_THRESHOLD, 289)
  const alone = voteOf(sideLegendOf({ ...voted("censure_motion", position("for", FOR), position("absent", ids("x", 1))), hollow: NONE, vacancies: { count: 0, of: "seats" } }))
  assert.equal(unvoicedOf(alone).label, "n'a pas voté pour :")
  assert.deepEqual(said(unvoicedOf(alone).parts), ["1 absent ou contre"])
})

test("when everyone voted there is no line for those who did not, and the note stays", () => {
  const legend = voteOf(sideLegendOf({ ...voted("ordinary", position("for", FOR), position("against", AGAINST)), hollow: NONE, vacancies: { count: 0, of: "seats" } }))
  assert.equal(legend.unvoiced, null)
  assert.equal(legend.caution, "Ne pas voter ne veut pas dire être contre.")
})

test("a deputy drawn without a position is told after the votes cast, under the data's name for a missing value", () => {
  const legend = voteOf(sideLegendOf({ ...voted("ordinary", position("for", FOR), part(MISSING, AGAINST, NOT_GIVEN)), hollow: NONE, vacancies: { count: 0, of: "seats" } }))
  assert.deepEqual(said(legend.cast), ["3 pour", "0 contre", "0 abstention", `2 ${NOT_GIVEN}`])
})

test("a value is drawn hollow in the legend when all its deputies are drawn hollow on the figure", () => {
  const hollow = new Set([...ABSENT, FOR[0] ?? assert.fail()])
  const legend = voteOf(sideLegendOf({ ...voted("ordinary", position("for", FOR), position("absent", ABSENT)), hollow, vacancies: { count: 0, of: "seats" } }))
  assert.deepEqual(
    legend.cast.map(value => value.hollow),
    [false, false, false],
  )
  assert.deepEqual(
    unvoicedOf(legend).parts.map(value => value.hollow),
    [true],
  )
  const values = valuesOf(sideLegendOf({ legend: swatches(part("a", ABSENT), part("b", FOR)), vote: null, hollow, vacancies: { count: 0, of: "seats" } }))
  assert.deepEqual(
    values.values.map(value => value.hollow),
    [true, false],
  )
})

test("the scale is marked strictly inside its range at a round step of 1, 2 or 5 times a power of ten, about six to the range", () => {
  assert.deepEqual(insideTicks(25, 83), [30, 40, 50, 60, 70, 80])
  assert.deepEqual(insideTicks(30, 80), [40, 50, 60, 70])
  assert.deepEqual(insideTicks(0, 1), [0.2, 0.4, 0.6, 0.8])
  assert.deepEqual(insideTicks(0, 6), [1, 2, 3, 4, 5])
  assert.deepEqual(insideTicks(0, 60), [10, 20, 30, 40, 50])
  assert.deepEqual(insideTicks(0, 24), [5, 10, 15, 20])
  assert.deepEqual(insideTicks(0, 12), [2, 4, 6, 8, 10])
  assert.deepEqual(insideTicks(0, 13), [5, 10])
  assert.deepEqual(insideTicks(0, 30), [5, 10, 15, 20, 25])
  assert.deepEqual(insideTicks(40, 40), [])
  assert.deepEqual(insideTicks(83, 25), [])
})

test("a ramp legend keeps the paint's scale and adds its inside ticks", () => {
  const ramp: Legend = { kind: "ramp", title: "Âge", unit: "ans", gradient: ["#fff", "#000"], min: 25, max: 83, mean: 52, ticks: [], missing: 0, valueOf: () => null }
  assert.deepEqual(sideLegendOf({ legend: ramp, vote: null, hollow: NONE, vacancies: { count: 3, of: "seats" } }), { kind: "ramp", legend: ramp, ticks: [30, 40, 50, 60, 70, 80] })
})

test("a value lights its deputies, the line of those who did not vote lights them all, an unknown value lights nobody", () => {
  const legend = sideLegendOf({ ...voted("ordinary", position("for", FOR), position("not_voting", NOT_VOTING), position("absent", ABSENT)), hollow: NONE, vacancies: { count: 0, of: "seats" } })
  assert.deepEqual(membersLit(legend, "for"), FOR)
  assert.deepEqual(membersLit(legend, "absent"), ABSENT)
  assert.deepEqual(membersLit(legend, "not_voting"), NOT_VOTING)
  assert.deepEqual(membersLit(legend, UNVOICED), [...NOT_VOTING, ...ABSENT])
  assert.deepEqual(membersLit(legend, "nothing"), [])
  const all = sideLegendOf({ ...voted("ordinary", position("for", FOR)), hollow: NONE, vacancies: { count: 0, of: "seats" } })
  assert.deepEqual(membersLit(all, UNVOICED), [])
  const unknown = ids("unknown", 1)
  const missing = sideLegendOf({ ...voted("ordinary", position("absent", ABSENT), part(MISSING, unknown, NOT_GIVEN)), hollow: NONE, vacancies: { count: 0, of: "seats" } })
  assert.deepEqual(membersLit(missing, MISSING), unknown)
  const values = sideLegendOf({ legend: swatches(part(UNVOICED, AGAINST)), vote: null, hollow: NONE, vacancies: { count: 0, of: "seats" } })
  assert.deepEqual(membersLit(values, UNVOICED), AGAINST)
})

test("a deputy's value is found among the values, and under those who did not vote, never on their head line", () => {
  const legend = sideLegendOf({ ...voted("ordinary", position("for", FOR), position("absent", ABSENT)), hollow: NONE, vacancies: { count: 0, of: "seats" } })
  assert.equal(keyOfDeputy(legend, FOR[1] ?? assert.fail()), "for")
  assert.equal(keyOfDeputy(legend, ABSENT[2] ?? assert.fail()), "absent")
  assert.equal(keyOfDeputy(legend, deputyId("elsewhere")), null)
  const allVoted = sideLegendOf({ ...voted("ordinary", position("for", FOR)), hollow: NONE, vacancies: { count: 0, of: "seats" } })
  assert.equal(keyOfDeputy(allVoted, FOR[2] ?? assert.fail()), "for")
  assert.equal(keyOfDeputy(allVoted, deputyId("elsewhere")), null)
  const ramp: Legend = { kind: "ramp", title: "Âge", unit: "ans", gradient: ["#fff", "#000"], min: 25, max: 83, mean: 52, ticks: [], missing: 0, valueOf: () => 40 }
  assert.equal(keyOfDeputy(sideLegendOf({ legend: ramp, vote: null, hollow: NONE, vacancies: { count: 0, of: "seats" } }), FOR[0] ?? assert.fail()), null)
  assert.equal(keyOfDeputy(sideLegendOf({ legend: swatches(part("b", FOR)), vote: null, hollow: NONE, vacancies: { count: 0, of: "seats" } }), FOR[0] ?? assert.fail()), "b")
})

test("a click lights a value until a second click on it, hovering lights a value only while none is clicked", () => {
  assert.equal(litKey(DARK), null)
  assert.equal(litKey({ hovered: "a", pressed: null }), "a")
  const pressed = pressedOn({ hovered: "a", pressed: null }, "b")
  assert.deepEqual(pressed, { hovered: "a", pressed: "b" })
  assert.equal(litKey(pressed), "b")
  assert.deepEqual(pressedOn(pressed, "c"), { hovered: "a", pressed: "c" })
  assert.deepEqual(pressedOn(pressed, "b"), { hovered: "a", pressed: null })
})

test("the vacancies are the empty seats the room draws or the empty constituencies the map draws, none without either", () => {
  const fit = { scale: 1, offset: { x: 0, y: 0 } }
  const seat = (number: string) => ({ x: 0, y: 0, number })
  const { room: drawing } = seatsOf({ deputies: [], emptySeats: [] }, { box: parseViewBox("0 0 1 1") ?? assert.fail("viewBox"), markup: "<g/>" })
  const room: Mark = { kind: "room", room: drawing, empty: [seat("1"), seat("2"), seat("3")], radius: 1, fit }
  const rule: Mark = { kind: "rule", from: { x: 0, y: 0 }, to: { x: 1, y: 0 }, tone: "base" }
  const layout: MapLayout = { width: 1, height: 1, radius: 1, rowGap: 1, pointOf: new Map(), order: [], frames: [], land: "", borders: "", zoomed: null, texts: [] }
  const map: Mark = { kind: "map", layout, empty: [{ x: 0, y: 0 }, { x: 1, y: 1 }], textSize: 1, fit }
  assert.deepEqual(drawnVacancies([rule, room]), { count: 3, of: "seats" })
  assert.deepEqual(drawnVacancies([rule, map]), { count: 2, of: "constituencies" })
  assert.deepEqual(drawnVacancies([rule]), { count: 0, of: "seats" })
})

test("a value pointed at in the vote's counts lights its deputies while it is pointed at, the legend's lit value lighting them again after", () => {
  const found = new Set(AGAINST)
  assert.equal(highlightOf(found, null, null), found)
  assert.deepEqual(highlightOf(found, null, FOR), new Set([...AGAINST, ...FOR]))
  assert.deepEqual(highlightOf(found, ABSENT, FOR), new Set([...AGAINST, ...ABSENT]))
  assert.deepEqual(highlightOf(found, ABSENT, null), new Set([...AGAINST, ...ABSENT]))
})

test("a value sits along the scale at its share of the range, the middle of a scale without range", () => {
  assert.equal(rampAt(AGE, 25), 0)
  assert.equal(rampAt(AGE, 85), 100)
  assert.equal(rampAt(AGE, 52), 45)
  assert.equal(rampAt({ ...AGE, min: 40, max: 40 }, 40), 0)
  assert.equal(rampAt({ ...AGE, min: 40, max: 40 }, 41), 100)
})

test("the scale marks the deputy previewed, else the deputy chosen, by their value, and nobody without one", () => {
  const [previewed, chosen, unknown] = [deputyId("p"), deputyId("c"), deputyId("u")]
  const ages = new Map([[previewed, 40], [chosen, 70]])
  const legend: RampLegend = { ...AGE, valueOf: id => ages.get(id) ?? null }
  assert.deepEqual(rampMark(legend, previewed, chosen), { id: previewed, value: 40, at: 25 })
  assert.deepEqual(rampMark(legend, null, chosen), { id: chosen, value: 70, at: 75 })
  assert.equal(rampMark(legend, null, null), null)
  assert.equal(rampMark(legend, unknown, chosen), null)
  assert.equal(rampMark({ ...AGE, valueOf: () => 50 }, null, null), null)
})

test("each value has a brief name for where room is short: a group its short name, the non-voting without why, a vote's other counts their words", () => {
  const groups = valuesOf(sideLegendOf({ legend: swatches(part("soc", FOR, "SOC", "Socialistes et apparentés"), part("m", AGAINST, "M.")), vote: null, hollow: NONE, vacancies: { count: 0, of: "seats" } }))
  assert.deepEqual(groups.values.map(v => v.brief), ["SOC", "M."])
  const briefs = (tally: Tally, kind: VoteKind = "ordinary") => {
    const legend = voteOf(sideLegendOf({ legend: swatches(), vote: { kind, tally }, hollow: NONE, vacancies: { count: 0, of: "seats" } }))
    return [...legend.cast, ...(legend.unvoiced?.parts ?? [])].map(v => `${v.count} ${v.brief}`)
  }
  assert.deepEqual(briefs({ for: 2, against: 1, abstain: 3, not_voting: 2, absent: 5 }), ["2 pour", "1 contre", "3 abstentions", "2 non-votants", "5 absents"])
  assert.deepEqual(briefs({ for: 1, against: 0, abstain: 1, not_voting: 1, absent: 1 }), ["1 pour", "0 contre", "1 abstention", "1 non-votant", "1 absent"])
  assert.deepEqual(briefs({ for: 120, against: 3, abstain: 0, not_voting: 1, absent: 2 }, "censure_motion"), ["120 pour", "1 non-votant", "5 absents ou contre"])
})

test("a map not loaded yet, or a layout without seats nor constituencies, draws no empty place", () => {
  assert.deepEqual(vacanciesOf("map", { emptySeats: [1, 2], places: null }), { count: 0, of: "constituencies" })
  for (const form of ["columns", "halfRings"] as const) assert.deepEqual(vacanciesOf(form, { emptySeats: [1, 2], places: null }), { count: 0, of: "seats" }, form)
  assert.deepEqual(vacanciesOf("hemicycle", { emptySeats: [1, 2], places: null }), { count: 2, of: "seats" })
})
