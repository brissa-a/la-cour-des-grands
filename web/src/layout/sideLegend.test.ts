import assert from "node:assert/strict"
import { test } from "node:test"
import { deputyId, type DeputyId } from "../data/deputyId.ts"
import { parseViewBox } from "../data/viewBox.ts"
import type { Mark } from "../forms/form.ts"
import type { Legend } from "../paint/paint.ts"
import { seatsOf } from "../sources/seats.ts"
import { MISSING, NOT_GIVEN, type ColoredPart } from "../sources/shapes.ts"
import { POSITION_COLORS } from "../sources/views.ts"
import type { VotePosition } from "../votes/positions.ts"
import {
  CENSURE_THRESHOLD,
  DARK,
  drawnEmptySeats,
  insideTicks,
  keyOfDeputy,
  litKey,
  membersLit,
  pressedOn,
  sideLegendOf,
  UNVOICED,
  type LegendValue,
  type SideLegend,
  type Unvoiced,
} from "./sideLegend.ts"

const ids = (prefix: string, count: number): DeputyId[] => Array.from({ length: count }, (_, i) => deputyId(`${prefix}${i}`))

const part = (key: string, members: readonly DeputyId[], label = key, title = label): ColoredPart => ({ key, label, title, caption: null, color: `#${key}`, members })

const swatches = (...parts: readonly ColoredPart[]): Legend => ({ kind: "swatches", title: "t", swatches: parts, keyOf: () => MISSING })

const position = (key: VotePosition, members: readonly DeputyId[]) => part(key, members)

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
  { label: "n'ont pas voté :", members: [], parts: [] },
  // @ts-expect-error a ramp carries no values to light
  { kind: "ramp", values: [], emptySeats: 0 },
  // @ts-expect-error the empty seats are said only beside the values of a feature, never under a vote
  { kind: "vote", cast: [], unvoiced: null, caution: "", emptySeats: 3 },
]

test("each value comes with its count, a group under its full name followed by its short one, a value without a short name under its name alone", () => {
  const legend = valuesOf(sideLegendOf({ legend: swatches(part("soc", FOR, "SOC", "Socialistes et apparentés"), part("m", AGAINST, "M.")), vote: null, hollow: NONE, emptySeats: 0 }))
  assert.deepEqual(said(legend.values), ["3 Socialistes et apparentés (SOC)", "2 M."])
  assert.deepEqual(
    legend.values.map(value => value.color),
    ["#soc", "#m"],
  )
})

test("the empty seats drawn are counted beside the values of a feature", () => {
  assert.equal(valuesOf(sideLegendOf({ legend: swatches(part("soc", FOR)), vote: null, hollow: NONE, emptySeats: 8 })).emptySeats, 8)
})

test("an ordinary vote always says for, against and abstentions, even when nobody cast them, then who did not vote: the non-voting before the absent", () => {
  const legend = voteOf(sideLegendOf({ legend: swatches(position("against", AGAINST), position("not_voting", NOT_VOTING), position("absent", ABSENT)), vote: "solemn", hollow: NONE, emptySeats: 8 }))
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
  const legend = voteOf(sideLegendOf({ legend: swatches(position("for", one), position("abstain", one), position("absent", one)), vote: "ordinary", hollow: NONE, emptySeats: 0 }))
  assert.deepEqual(said(legend.cast), ["1 pour", "0 contre", "1 abstention"])
  assert.equal(unvoicedOf(legend).label, "n'a pas voté :")
  assert.deepEqual(said(unvoicedOf(legend).parts), ["1 absent"])
  const two = voteOf(sideLegendOf({ legend: swatches(position("abstain", ids("a", 2)), position("not_voting", ids("n", 1))), vote: "ordinary", hollow: NONE, emptySeats: 0 }))
  assert.deepEqual(said(two.cast), ["0 pour", "0 contre", "2 abstentions"])
  assert.deepEqual(said(unvoicedOf(two).parts), ["1 non-votant (présidence ou ministre)"])
})

test("on a censure motion only the votes for count: the deputies against it are told with the absents, and the note gives the 289 votes it needs", () => {
  const abstaining = ids("abstain", 1)
  const legend = voteOf(
    sideLegendOf({ legend: swatches(position("for", FOR), position("against", AGAINST), position("abstain", abstaining), position("not_voting", NOT_VOTING), position("absent", ABSENT)), vote: "censure_motion", hollow: NONE, emptySeats: 0 }),
  )
  assert.deepEqual(said(legend.cast), ["3 pour"])
  assert.equal(unvoicedOf(legend).label, "n'ont pas voté pour :")
  assert.deepEqual(said(unvoicedOf(legend).parts), ["2 non-votants (présidence ou ministres)", "7 absents ou contre"])
  assert.match(legend.caution, /^Une motion de censure est un vote pour renverser le Gouvernement\. Elle doit réunir 289 voix pour être adoptée\./)
  assert.equal(CENSURE_THRESHOLD, 289)
  const alone = voteOf(sideLegendOf({ legend: swatches(position("for", FOR), position("absent", ids("x", 1))), vote: "censure_motion", hollow: NONE, emptySeats: 0 }))
  assert.equal(unvoicedOf(alone).label, "n'a pas voté pour :")
  assert.deepEqual(said(unvoicedOf(alone).parts), ["1 absent ou contre"])
})

test("when everyone voted there is no line for those who did not, and the note stays", () => {
  const legend = voteOf(sideLegendOf({ legend: swatches(position("for", FOR), position("against", AGAINST)), vote: "ordinary", hollow: NONE, emptySeats: 0 }))
  assert.equal(legend.unvoiced, null)
  assert.equal(legend.caution, "Ne pas voter ne veut pas dire être contre.")
})

test("a deputy drawn without a position is told after the votes cast, under the data's name for a missing value", () => {
  const legend = voteOf(sideLegendOf({ legend: swatches(position("for", FOR), part(MISSING, AGAINST, NOT_GIVEN)), vote: "ordinary", hollow: NONE, emptySeats: 0 }))
  assert.deepEqual(said(legend.cast), ["3 pour", "0 contre", "0 abstention", `2 ${NOT_GIVEN}`])
})

test("a value is drawn hollow in the legend when all its deputies are drawn hollow on the figure", () => {
  const hollow = new Set([...ABSENT, FOR[0] ?? assert.fail()])
  const legend = voteOf(sideLegendOf({ legend: swatches(position("for", FOR), position("absent", ABSENT)), vote: "ordinary", hollow, emptySeats: 0 }))
  assert.deepEqual(
    legend.cast.map(value => value.hollow),
    [false, false, false],
  )
  assert.deepEqual(
    unvoicedOf(legend).parts.map(value => value.hollow),
    [true],
  )
  const values = valuesOf(sideLegendOf({ legend: swatches(part("a", ABSENT), part("b", FOR)), vote: null, hollow, emptySeats: 0 }))
  assert.deepEqual(
    values.values.map(value => value.hollow),
    [true, false],
  )
})

test("the age scale is marked at the round tens strictly inside its range", () => {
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
  assert.deepEqual(sideLegendOf({ legend: ramp, vote: null, hollow: NONE, emptySeats: 3 }), { kind: "ramp", legend: ramp, ticks: [30, 40, 50, 60, 70, 80] })
})

test("a value lights its deputies, the line of those who did not vote lights them all, an unknown value lights nobody", () => {
  const legend = sideLegendOf({ legend: swatches(position("for", FOR), position("not_voting", NOT_VOTING), position("absent", ABSENT)), vote: "ordinary", hollow: NONE, emptySeats: 0 })
  assert.deepEqual(membersLit(legend, "for"), FOR)
  assert.deepEqual(membersLit(legend, "absent"), ABSENT)
  assert.deepEqual(membersLit(legend, "not_voting"), NOT_VOTING)
  assert.deepEqual(membersLit(legend, UNVOICED), [...NOT_VOTING, ...ABSENT])
  assert.deepEqual(membersLit(legend, "nothing"), [])
  const all = sideLegendOf({ legend: swatches(position("for", FOR)), vote: "ordinary", hollow: NONE, emptySeats: 0 })
  assert.deepEqual(membersLit(all, UNVOICED), [])
  const unknown = ids("unknown", 1)
  const missing = sideLegendOf({ legend: swatches(position("absent", ABSENT), part(MISSING, unknown, NOT_GIVEN)), vote: "ordinary", hollow: NONE, emptySeats: 0 })
  assert.deepEqual(membersLit(missing, MISSING), unknown)
  const values = sideLegendOf({ legend: swatches(part(UNVOICED, AGAINST)), vote: null, hollow: NONE, emptySeats: 0 })
  assert.deepEqual(membersLit(values, UNVOICED), AGAINST)
})

test("a deputy's value is found among the values, and under those who did not vote, never on their head line", () => {
  const legend = sideLegendOf({ legend: swatches(position("for", FOR), position("absent", ABSENT)), vote: "ordinary", hollow: NONE, emptySeats: 0 })
  assert.equal(keyOfDeputy(legend, FOR[1] ?? assert.fail()), "for")
  assert.equal(keyOfDeputy(legend, ABSENT[2] ?? assert.fail()), "absent")
  assert.equal(keyOfDeputy(legend, deputyId("elsewhere")), null)
  const allVoted = sideLegendOf({ legend: swatches(position("for", FOR)), vote: "ordinary", hollow: NONE, emptySeats: 0 })
  assert.equal(keyOfDeputy(allVoted, FOR[2] ?? assert.fail()), "for")
  assert.equal(keyOfDeputy(allVoted, deputyId("elsewhere")), null)
  const ramp: Legend = { kind: "ramp", title: "Âge", unit: "ans", gradient: ["#fff", "#000"], min: 25, max: 83, mean: 52, ticks: [], missing: 0, valueOf: () => 40 }
  assert.equal(keyOfDeputy(sideLegendOf({ legend: ramp, vote: null, hollow: NONE, emptySeats: 0 }), FOR[0] ?? assert.fail()), null)
  assert.equal(keyOfDeputy(sideLegendOf({ legend: swatches(part("b", FOR)), vote: null, hollow: NONE, emptySeats: 0 }), FOR[0] ?? assert.fail()), "b")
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

test("the empty seats are those the room draws, none without a room", () => {
  const fit = { scale: 1, offset: { x: 0, y: 0 } }
  const seat = (number: string) => ({ x: 0, y: 0, number })
  const { room: drawing } = seatsOf({ deputies: [], emptySeats: [] }, { box: parseViewBox("0 0 1 1") ?? assert.fail("viewBox"), markup: "<g/>" })
  const room: Mark = { kind: "room", room: drawing, empty: [seat("1"), seat("2"), seat("3")], radius: 1, fit }
  const rule: Mark = { kind: "rule", from: { x: 0, y: 0 }, to: { x: 1, y: 0 }, tone: "base" }
  assert.equal(drawnEmptySeats([rule, room]), 3)
  assert.equal(drawnEmptySeats([rule]), 0)
})
