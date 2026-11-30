import assert from "node:assert/strict"
import { test } from "node:test"
import { isoDate } from "../data/isoDate.ts"
import type { NumberFeature } from "../data/features.ts"
import { VOTE } from "../sources/shapes.ts"
import { HEMICYCLE, VOTE_COLOR, type View } from "../view/view.ts"
import type { ReadVote } from "./sources.ts"
import { drawnVote, shownVote, type ReadyVote, type VoteView } from "./useVoteView.ts"
import { voteId } from "./voteId.ts"

const id = voteId("VTANR5L17V1")
const date = isoDate("2024-10-08")
assert.ok(id && date)
const read: ReadVote = {
  vote: { id, number: 1, date, title: "t", kind: "ordinary", result: "adopted", major: true, bill: null, file: "f", url: "u" },
  table: { order: ["for"], label: { for: "Pour", against: "Contre", abstain: "Abstention", not_voting: "Non-votant", absent: "Absent" } },
  reading: { roster: new Map(), positions: new Map(), tally: { for: 0, against: 0, abstain: 0, not_voting: 0, absent: 0 } },
}
const ready: ReadyVote = { status: "ready", read, labels: { kind: { ordinary: "", solemn: "", censure_motion: "" }, result: { adopted: "", rejected: "" } } }

test("while a picked vote loads, the previous vote stays shown but is not settled, so nothing is arranged or coloured from it", () => {
  assert.deepEqual(shownVote({ status: "loading", previous: ready }), { read, settled: false })
  assert.deepEqual(shownVote({ status: "loading", previous: null }), { read: null, settled: false })
})

test("a loaded vote is shown and settled, and a view with no vote, a missing or a failed one shows none but is settled", () => {
  assert.deepEqual(shownVote(ready), { read, settled: true })
  for (const status of ["none", "missing", "failed"] as const) assert.deepEqual(shownVote({ status }), { read: null, settled: true })
})

const AGE: NumberFeature = { kind: "number", key: "deputies/init.csv:age", file: "deputies/init.csv", column: "age", title: "Âge" }
const BY_AGE = { paint: "gradient", of: AGE } as const
const STATES: readonly VoteView[] = [ready, { status: "loading", previous: ready }, { status: "loading", previous: null }, { status: "missing" }, { status: "failed" }]

test("a vote kept but read by neither the colour nor the layout draws nothing from it and holds nothing back while it loads", () => {
  const kept: View = { scrutin: id, color: BY_AGE, layout: HEMICYCLE }
  for (const state of STATES) {
    assert.deepEqual(drawnVote(kept, state), { status: "none" })
    assert.deepEqual(shownVote(drawnVote(kept, state)), { read: null, settled: true })
  }
})

test("a vote the colour or the layout reads is drawn in whatever state it is in", () => {
  const views: readonly View[] = [
    { scrutin: id, color: VOTE_COLOR, layout: HEMICYCLE },
    { scrutin: id, color: BY_AGE, layout: { form: "columns", picks: { main: VOTE } } },
  ]
  for (const view of views) for (const state of STATES) assert.equal(drawnVote(view, state), state)
})
