import assert from "node:assert/strict"
import { test } from "node:test"
import { VOTE_COLOR, type View } from "../view/view.ts"
import type { ReadVote } from "../votes/sources.ts"
import type { ReadyVote } from "../votes/useVoteView.ts"
import type { VoteLabels } from "../votes/votes.ts"
import { DEFAULT_VIEW, GROUP_COLOR, HEMICYCLE, readVoteOf, SCRUTIN, SEATS, VOTE_COLUMNS } from "./fixtures.test.ts"
import { askNote, boxTitle, handleLabel, tallyText, voteBoxOf } from "./voteBox.ts"

const LABELS: VoteLabels = {
  kind: { ordinary: "Scrutin ordinaire", solemn: "Scrutin solennel", censure_motion: "Motion de censure" },
  result: { adopted: "Adopté", rejected: "Rejeté" },
}

const NO_UNPLACED = { vacant: 0, unseated: 0, unseatedSuccessor: 0 }

function ready(read: ReadVote): ReadyVote {
  return { status: "ready", read, labels: LABELS }
}

function titled(title: string): ReadVote {
  const read = readVoteOf([])
  return { ...read, vote: { ...read.vote, title } }
}

const COLORED: View = { scrutin: SCRUTIN, color: VOTE_COLOR, layout: HEMICYCLE }
const KEPT: View = { scrutin: SCRUTIN, color: GROUP_COLOR, layout: HEMICYCLE }
const RANKED: View = { scrutin: SCRUTIN, color: GROUP_COLOR, layout: VOTE_COLUMNS }

test("an open ballot is told as its votes for, against and abstaining, then those who did not vote, each in the singular or plural", () => {
  assert.equal(tallyText("ordinary", { for: 71, against: 135, abstain: 33, not_voting: 2, absent: 334 }), "71 pour, 135 contre, 33 abstentions, 336 n'ont pas voté.")
  assert.equal(tallyText("solemn", { for: 1, against: 0, abstain: 1, not_voting: 0, absent: 1 }), "1 pour, 0 contre, 1 abstention, 1 n'a pas voté.")
  assert.equal(tallyText("ordinary", { for: 2, against: 3, abstain: 0, not_voting: 0, absent: 0 }), "2 pour, 3 contre, 0 abstention.")
})

test("a censure motion is told as its votes for against the absolute majority it needs, its other positions not being recorded", () => {
  assert.equal(tallyText("censure_motion", { for: 189, against: 0, abstain: 0, not_voting: 2, absent: 386 }), "189 voix pour, 289 nécessaires.")
})

test("the box titles a vote with its official title, capitalised, without its final full stop, and cut at a word past four lines of the panel", () => {
  assert.equal(boxTitle(titled("la motion de censure.").vote), "La motion de censure")
  assert.equal(boxTitle(titled("l'article 49, alinéa 2").vote), "L'article 49, alinéa 2")
  assert.equal(boxTitle(titled("la proposition de M. Dupont.").vote), "La proposition de M. Dupont")
  const long = boxTitle(titled(`${"mot ".repeat(37)}fin de la phrase.`).vote)
  assert.equal(long, `Mot${" mot".repeat(36)}…`)
  assert.equal(boxTitle(titled(`${"a".repeat(149)}.`).vote).length, 149)
})

test("a vote kept is told by its result, its date, its tally and the deputies sitting that day, and says where to show it while neither the colour nor the layout reads it", () => {
  const read = readVoteOf(["for", "for", "against", "absent"])
  const box = voteBoxOf({ view: COLORED, kept: ready(read), missing: false, sitting: { emptySeats: SEATS.empty, unplaced: { ...NO_UNPLACED, vacant: 1 } } })
  assert.deepEqual(box, {
    kind: "vote",
    vote: read.vote,
    title: "T",
    result: "Adopté",
    date: "20 juillet 2026",
    tally: "2 pour, 1 contre, 0 abstention, 1 n'a pas voté.",
    notes: ["Composition au 20 juil. 2026 · 2 sièges vides", "1 non dessiné · circonscription vacante aujourd'hui, siège inconnu"],
    hint: null,
  })
  const hint = (view: View) => {
    const kept = voteBoxOf({ view, kept: ready(read), missing: false, sitting: null })
    return kept.kind === "vote" && kept.hint
  }
  assert.equal(hint(RANKED), null)
  assert.equal(hint(KEPT), "Pas montré dans cette vue : choisissez « leur vote » dans la phrase en haut.")
})

test("a vote whose sitting is today's adds no note on the deputies sitting that day", () => {
  const box = voteBoxOf({ view: COLORED, kept: ready(readVoteOf(["for"])), missing: false, sitting: null })
  assert.deepEqual(box.kind === "vote" && box.notes, [])
})

test("the box waits while the positions of the vote load, says when they failed and offers to try again only then, and says when the vote asked in the address does not exist", () => {
  assert.deepEqual(voteBoxOf({ view: COLORED, kept: { status: "loading", previous: ready(readVoteOf(["for"])) }, missing: false, sitting: null }), {
    kind: "waiting",
    text: "Chargement des positions du vote…",
    retry: false,
  })
  assert.deepEqual(voteBoxOf({ view: COLORED, kept: { status: "failed" }, missing: false, sitting: null }), {
    kind: "waiting",
    text: "Les positions du vote n'ont pas pu être chargées.",
    retry: true,
  })
  const missing = { kind: "empty", note: "Le vote demandé dans l'adresse n'existe pas : la vue s'affiche sans lui." }
  assert.deepEqual(voteBoxOf({ view: COLORED, kept: { status: "missing" }, missing: false, sitting: null }), missing)
  assert.deepEqual(voteBoxOf({ view: DEFAULT_VIEW, kept: { status: "none" }, missing: true, sitting: null }), missing)
  assert.deepEqual(voteBoxOf({ view: DEFAULT_VIEW, kept: { status: "none" }, missing: false, sitting: null }), { kind: "empty", note: null })
})

test("a vote asked by the colour says each point will take its deputy's vote, one asked by the layout that the deputies will be ranked by it", () => {
  assert.equal(askNote({ channel: "color", choice: VOTE_COLOR }), "Choisissez un vote : chaque point prendra la couleur du vote de son député.")
  assert.equal(askNote({ channel: "layout", choice: VOTE_COLUMNS }), "Choisissez un vote : les députés seront rangés selon leur vote.")
  assert.equal(askNote(null), null)
})

test("the phone's sheet is handled by « Les votes », the vote it keeps, shown or not, or what holds its positions back", () => {
  const box = (view: View, kept: Parameters<typeof voteBoxOf>[0]["kept"]) => handleLabel(voteBoxOf({ view, kept, missing: false, sitting: null }))
  assert.equal(box(DEFAULT_VIEW, { status: "none" }), "Les votes")
  assert.equal(handleLabel(voteBoxOf({ view: DEFAULT_VIEW, kept: { status: "none" }, missing: true, sitting: null })), "Les votes")
  assert.equal(box(COLORED, ready(titled("motion de censure déposée par Mme Panot."))), "Vote : Motion de censure déposée par Mme Panot")
  assert.equal(box(KEPT, ready(titled("motion de censure déposée par Mme Panot."))), "Vote : Motion de censure déposée par Mme Panot")
  assert.equal(box(COLORED, { status: "loading", previous: null }), "Chargement des positions du vote…")
  assert.equal(box(COLORED, { status: "failed" }), "Les positions du vote n'ont pas pu être chargées.")
})
