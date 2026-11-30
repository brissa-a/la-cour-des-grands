import { CENSURE_THRESHOLD } from "../layout/sideLegend.ts"
import { longDate } from "../profile/format.ts"
import { shownView, type View } from "../view/view.ts"
import type { Tally } from "../votes/reading.ts"
import type { PastSitting } from "../votes/sitting.ts"
import type { VoteView as LoadedVote } from "../votes/useVoteView.ts"
import { voteTitle, type Vote, type VoteKind } from "../votes/votes.ts"
import type { Channel } from "./rows.ts"
import { composition } from "./summary.ts"
import { undrawnNotes } from "./voteTexts.ts"
import type { Intent } from "./viewState.ts"
import { clipped } from "./votesList.ts"

export type VoteBox =
  | { readonly kind: "empty"; readonly note: string | null }
  | { readonly kind: "waiting"; readonly text: string; readonly retry: boolean }
  | {
      readonly kind: "vote"
      readonly vote: Vote
      readonly title: string
      readonly result: string
      readonly date: string
      readonly tally: string
      readonly notes: readonly string[]
      readonly hint: string | null
    }

export type VoteBoxInputs = {
  readonly view: View
  readonly kept: LoadedVote
  readonly missing: boolean
  readonly sitting: Pick<PastSitting<unknown>, "emptySeats" | "unplaced"> | null
}

// The catalog has only the official titles, up to 340 characters: the box keeps about four lines of the panel.
const BOX_TITLE = 150

const NOT_SHOWN = "Pas montré dans cette vue : choisissez « leur vote » dans la phrase en haut."

const MISSING = "Le vote demandé dans l'adresse n'existe pas : la vue s'affiche sans lui."
const LOADING = "Chargement des positions du vote…"
const FAILED = "Les positions du vote n'ont pas pu être chargées."

const ASKS: Readonly<Record<Channel, string>> = {
  color: "Choisissez un vote : chaque point prendra la couleur du vote de son député.",
  layout: "Choisissez un vote : les députés seront rangés selon leur vote.",
}

export function voteBoxOf({ view, kept, missing, sitting }: VoteBoxInputs): VoteBox {
  switch (kept.status) {
    case "none":
      return { kind: "empty", note: missing ? MISSING : null }
    case "missing":
      return { kind: "empty", note: MISSING }
    case "loading":
      return { kind: "waiting", text: LOADING, retry: false }
    case "failed":
      return { kind: "waiting", text: FAILED, retry: true }
    case "ready": {
      const { vote, reading } = kept.read
      return {
        kind: "vote",
        vote,
        title: boxTitle(vote),
        result: kept.labels.result[vote.result],
        date: longDate(vote.date),
        tally: tallyText(vote.kind, reading.tally),
        notes: sitting === null ? [] : [composition(vote.date, sitting.emptySeats.length), ...undrawnNotes(sitting.unplaced)],
        hint: shownView(view).scrutin === null ? NOT_SHOWN : null,
      }
    }
  }
}

export function boxTitle(vote: Vote): string {
  return clipped(voteTitle(vote).replace(/\.$/u, ""), BOX_TITLE)
}

export function tallyText(kind: VoteKind, tally: Tally): string {
  if (kind === "censure_motion") return `${tally.for} voix pour, ${CENSURE_THRESHOLD} nécessaires.`
  const unvoiced = tally.not_voting + tally.absent
  const counts = [`${tally.for} pour`, `${tally.against} contre`, `${tally.abstain} ${tally.abstain > 1 ? "abstentions" : "abstention"}`]
  if (unvoiced > 0) counts.push(`${unvoiced} ${unvoiced > 1 ? "n'ont pas voté" : "n'a pas voté"}`)
  return `${counts.join(", ")}.`
}

export function askNote(pending: Intent | null): string | null {
  return pending === null ? null : ASKS[pending.channel]
}

export function handleLabel(box: VoteBox): string {
  switch (box.kind) {
    case "empty":
      return "Les votes"
    case "waiting":
      return box.text
    case "vote":
      return `Vote : ${box.title}`
  }
}
