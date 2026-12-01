import assert from "node:assert/strict"
import { SEAT, VOTE, type Source } from "../sources/shapes.ts"
import { test } from "node:test"
import { VOTE_COLOR, type PlainView, type View, type VoteView } from "../view/view.ts"
import { AGE, AGE_COLOR, CIVILITY_COLOR, DEFAULT_VIEW, FEATURES, GROUP, GROUP_COLOR, GROUP_COLUMNS, HEMICYCLE, SCRUTIN, VOTE_COLUMNS, VOTE_RINGS } from "./fixtures.test.ts"
import { offerRows, rowKey, type Offer } from "./rows.ts"
import { chosenVote, cleared, initialState, opted, pendingIntent, picked, type Intent, type NoVote, type ViewState, type VoteChosen } from "./viewState.ts"

const ROWS = offerRows({ features: FEATURES, order: [GROUP.key], positions: [SEAT] })

function offer(source: Source, channel: "color" | "layout", index = 0): Offer {
  const row = ROWS.find(r => r.key === rowKey(source)) ?? assert.fail(source.kind)
  return row[channel][index] ?? assert.fail(`${source.kind} ${channel} ${index}`)
}

const RINGS = offer(VOTE, "layout", 1)
const NOTHING: NoVote = { kind: "none", view: DEFAULT_VIEW, fallback: GROUP_COLOR, pending: null }
const WAITING_RINGS: NoVote = { ...NOTHING, pending: { channel: "layout", choice: VOTE_RINGS } }
const KEPT: VoteView = { scrutin: SCRUTIN, color: GROUP_COLOR, layout: HEMICYCLE }
const chosen = (view: VoteView): VoteChosen => ({ kind: "chosen", view, fallback: GROUP_COLOR })

export const impossible: readonly (Intent | ViewState)[] = [
  // @ts-expect-error an intent waits only for a choice that reads the vote
  { channel: "color", choice: GROUP_COLOR },
  // @ts-expect-error an intent holds a choice of its own channel
  { channel: "color", choice: VOTE_COLUMNS },
  // @ts-expect-error a chosen vote leaves no intent waiting
  { kind: "chosen", view: KEPT, fallback: GROUP_COLOR, pending: null },
  // @ts-expect-error a chosen vote is kept by its view, even when no channel shows it
  { kind: "chosen", view: DEFAULT_VIEW, fallback: GROUP_COLOR },
  // @ts-expect-error with no vote chosen the view keeps none
  { kind: "none", view: KEPT, fallback: GROUP_COLOR, pending: null },
]

test("a view read with a scrutin starts with that vote chosen, and one without starts with nothing waiting", () => {
  const voted: View = { scrutin: SCRUTIN, color: VOTE_COLOR, layout: HEMICYCLE }
  assert.deepEqual(initialState({ view: voted, fallback: AGE_COLOR }), { kind: "chosen", view: voted, fallback: AGE_COLOR })
  assert.deepEqual(initialState({ view: KEPT, fallback: GROUP_COLOR }), chosen(KEPT))
  assert.equal(chosenVote(chosen(KEPT)), SCRUTIN)
  assert.deepEqual(initialState({ view: DEFAULT_VIEW, fallback: GROUP_COLOR }), NOTHING)
  assert.equal(chosenVote(initialState({ view: voted, fallback: AGE_COLOR })), SCRUTIN)
  assert.equal(chosenVote(WAITING_RINGS), null)
  assert.deepEqual(pendingIntent(WAITING_RINGS), { channel: "layout", choice: VOTE_RINGS })
  assert.equal(pendingIntent(chosen(KEPT)), null)
})

test("a plain choice in the channel an intent waits for drops the intent, and one in the other channel keeps it", () => {
  const columns = opted(WAITING_RINGS, offer(GROUP, "layout"))
  assert.deepEqual(columns, { state: { ...NOTHING, view: { scrutin: null, color: GROUP_COLOR, layout: GROUP_COLUMNS } }, asksVote: false })
  assert.deepEqual(picked(columns.state, SCRUTIN).view, { scrutin: SCRUTIN, color: VOTE_COLOR, layout: GROUP_COLUMNS })
  const age = opted(WAITING_RINGS, offer(AGE, "color"))
  assert.deepEqual(age.state, { kind: "none", view: { scrutin: null, color: AGE_COLOR, layout: HEMICYCLE }, fallback: AGE_COLOR, pending: WAITING_RINGS.pending })
  assert.deepEqual(picked(age.state, SCRUTIN).view, { scrutin: SCRUTIN, color: AGE_COLOR, layout: VOTE_RINGS })
  const waitingColour: NoVote = { ...NOTHING, pending: { channel: "color", choice: VOTE_COLOR } }
  assert.equal(pendingIntent(opted(waitingColour, offer(AGE, "color")).state), null)
  assert.deepEqual(pendingIntent(opted(waitingColour, offer(GROUP, "layout")).state), waitingColour.pending)
})

test("a scrutin picked while an option waits applies that option: the vote in half-rings keeps the colour, the vote in colour keeps the layout", () => {
  const age: PlainView = { scrutin: null, color: AGE_COLOR, layout: GROUP_COLUMNS }
  assert.deepEqual(picked({ kind: "none", view: age, fallback: AGE_COLOR, pending: { channel: "layout", choice: VOTE_RINGS } }, SCRUTIN), {
    kind: "chosen",
    view: { scrutin: SCRUTIN, color: AGE_COLOR, layout: VOTE_RINGS },
    fallback: AGE_COLOR,
  })
  assert.deepEqual(picked({ kind: "none", view: age, fallback: AGE_COLOR, pending: { channel: "color", choice: VOTE_COLOR } }, SCRUTIN).view, {
    scrutin: SCRUTIN,
    color: VOTE_COLOR,
    layout: GROUP_COLUMNS,
  })
})

test("a scrutin picked with nothing waiting colours by the vote and leaves the layout as it is, keeping the colour it replaces to fall back on", () => {
  const picking = picked({ kind: "none", view: { scrutin: null, color: AGE_COLOR, layout: GROUP_COLUMNS }, fallback: AGE_COLOR, pending: null }, SCRUTIN)
  assert.deepEqual(picking, { kind: "chosen", view: { scrutin: SCRUTIN, color: VOTE_COLOR, layout: GROUP_COLUMNS }, fallback: AGE_COLOR })
  assert.deepEqual(picked(chosen({ scrutin: SCRUTIN, color: GROUP_COLOR, layout: VOTE_RINGS }), SCRUTIN).view, { scrutin: SCRUTIN, color: VOTE_COLOR, layout: VOTE_RINGS })
})

test("a plain option changes its own channel only, keeps in the view a scrutin no channel shows any more, and keeps the colour to fall back on", () => {
  assert.deepEqual(opted(NOTHING, offer(AGE, "color")).state, { ...NOTHING, view: { scrutin: null, color: AGE_COLOR, layout: HEMICYCLE }, fallback: AGE_COLOR })
  assert.deepEqual(opted(NOTHING, offer(GROUP, "layout")).state.view, { scrutin: null, color: GROUP_COLOR, layout: GROUP_COLUMNS })
  const voted = chosen({ scrutin: SCRUTIN, color: VOTE_COLOR, layout: HEMICYCLE })
  assert.deepEqual(opted(voted, offer(AGE, "color")), { state: { ...voted, view: { scrutin: SCRUTIN, color: AGE_COLOR, layout: HEMICYCLE }, fallback: AGE_COLOR }, asksVote: false })
  const ringed = chosen({ scrutin: SCRUTIN, color: AGE_COLOR, layout: VOTE_RINGS })
  assert.deepEqual(opted(ringed, offer(GROUP, "layout")).state, { ...ringed, view: { scrutin: SCRUTIN, color: AGE_COLOR, layout: GROUP_COLUMNS }, fallback: AGE_COLOR })
  assert.deepEqual(opted(voted, offer(GROUP, "layout")).state, { ...voted, view: { scrutin: SCRUTIN, color: VOTE_COLOR, layout: GROUP_COLUMNS } })
})

test("a vote option brings back a remembered scrutin that had left the view", () => {
  const left = chosen(KEPT)
  assert.deepEqual(opted(left, offer(VOTE, "color")).state.view, { scrutin: SCRUTIN, color: VOTE_COLOR, layout: HEMICYCLE })
  assert.deepEqual(opted(left, offer(VOTE, "layout", 0)).state.view, { scrutin: SCRUTIN, color: GROUP_COLOR, layout: VOTE_COLUMNS })
})

test("clearing the vote forgets it and any intent, and puts back the last plain colour and the hemicycle in the channels that showed it", () => {
  const voted: VoteChosen = { kind: "chosen", view: { scrutin: SCRUTIN, color: VOTE_COLOR, layout: VOTE_RINGS }, fallback: CIVILITY_COLOR }
  assert.deepEqual(cleared(voted), { kind: "none", view: { scrutin: null, color: CIVILITY_COLOR, layout: HEMICYCLE }, fallback: CIVILITY_COLOR, pending: null })
  const columns: VoteChosen = { ...voted, view: { scrutin: SCRUTIN, color: AGE_COLOR, layout: VOTE_COLUMNS } }
  assert.deepEqual(cleared(columns).view, { scrutin: null, color: AGE_COLOR, layout: HEMICYCLE })
  assert.deepEqual(cleared(WAITING_RINGS), NOTHING)
})

test("a vote option picked from the phrase asks for a scrutin every time, even the one already waited for", () => {
  const asking = { state: WAITING_RINGS, asksVote: true }
  assert.deepEqual(opted(NOTHING, RINGS), asking)
  assert.deepEqual(opted(WAITING_RINGS, RINGS), asking)
  assert.deepEqual(opted(WAITING_RINGS, offer(VOTE, "color")), { state: { ...NOTHING, pending: { channel: "color", choice: VOTE_COLOR } }, asksVote: true })
})

test("a plain option never asks for a scrutin, and a vote option shows a chosen scrutin at once without asking for one", () => {
  for (const plain of [offer(AGE, "color"), offer(GROUP, "layout")]) {
    assert.equal(opted(WAITING_RINGS, plain).asksVote, false)
    assert.equal(opted(NOTHING, plain).asksVote, false)
  }
  const left = chosen(KEPT)
  assert.deepEqual(opted(left, RINGS), { state: { ...left, view: { scrutin: SCRUTIN, color: GROUP_COLOR, layout: VOTE_RINGS } }, asksVote: false })
})
