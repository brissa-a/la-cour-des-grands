import type { LayoutChoice } from "../forms/registry.ts"
import type { ColorChoice } from "../paint/registry.ts"
import { readsVote, viewWithScrutin, VOTE_COLOR, withoutScrutin, type ParsedView, type Plain, type PlainView, type ReadsVote, type View } from "../view/view.ts"
import type { VoteId } from "../votes/voteId.ts"
import { choiceKey, type Channel, type Offer } from "./rows.ts"

export type Intent =
  | { readonly channel: "color"; readonly choice: ReadsVote<ColorChoice> }
  | { readonly channel: "layout"; readonly choice: ReadsVote<LayoutChoice> }

type Fallback = { readonly fallback: Plain<ColorChoice> }

export type NoVote = Fallback & { readonly kind: "none"; readonly view: PlainView; readonly pending: Intent | null }

export type VoteChosen = Fallback & { readonly kind: "chosen"; readonly vote: VoteId; readonly view: View }

export type ViewState = NoVote | VoteChosen

export type Press = { readonly kind: "view" } | { readonly kind: "wait"; readonly waiting: boolean }

type Pressed = { readonly state: ViewState; readonly press: Press }

export type Opted = { readonly state: ViewState; readonly asksVote: boolean }

type Waiting = (pending: Intent | null, intent: Intent) => Intent | null

const VIEWED: Press = { kind: "view" }

export function initialState({ view, fallback }: Pick<ParsedView, "view" | "fallback">): ViewState {
  return view.scrutin === null ? { kind: "none", view, fallback, pending: null } : { kind: "chosen", vote: view.scrutin, view, fallback }
}

export function chosenVote(state: ViewState): VoteId | null {
  return state.kind === "chosen" ? state.vote : null
}

export function pendingIntent(state: ViewState): Intent | null {
  return state.kind === "none" ? state.pending : null
}

export function pressed(state: ViewState, offer: Offer): Pressed {
  return chosenBy(state, offer, toggledWait)
}

export function opted(state: ViewState, offer: Offer): Opted {
  const { state: next, press } = chosenBy(state, offer, askedWait)
  return { state: next, asksVote: press.kind === "wait" }
}

export function picked(state: ViewState, vote: VoteId): VoteChosen {
  return shown({ kind: "chosen", vote, view: state.view, fallback: state.fallback }, pickedView(state.view, pendingIntent(state), vote))
}

export function cleared(state: ViewState): NoVote {
  return { kind: "none", view: withoutScrutin(state.view, state.fallback), fallback: state.fallback, pending: null }
}

export function waitsFor(pending: Intent | null, glyph: { readonly choice: ColorChoice | LayoutChoice }): boolean {
  return pending !== null && choiceKey(pending.choice) === choiceKey(glyph.choice)
}

function chosenBy(state: ViewState, offer: Offer, waiting: Waiting): Pressed {
  switch (state.kind) {
    case "chosen":
      return { state: shown(state, applied(offer, state.view, state.vote)), press: VIEWED }
    case "none":
      return chosenWithoutVote(state, offer, waiting)
  }
}

function chosenWithoutVote(state: NoVote, offer: Offer, waiting: Waiting): Pressed {
  const { view, pending } = state
  switch (offer.channel) {
    case "color":
      if (readsVote(offer.choice)) return waited(state, { channel: "color", choice: offer.choice }, waiting)
      return {
        state: { ...state, view: { scrutin: null, color: offer.choice, layout: view.layout }, fallback: offer.choice, pending: outlived(pending, "color") },
        press: VIEWED,
      }
    case "layout":
      if (readsVote(offer.choice)) return waited(state, { channel: "layout", choice: offer.choice }, waiting)
      return { state: { ...state, view: { scrutin: null, color: view.color, layout: offer.choice }, pending: outlived(pending, "layout") }, press: VIEWED }
  }
}

function waited(state: NoVote, intent: Intent, waiting: Waiting): Pressed {
  const pending = waiting(state.pending, intent)
  return { state: { ...state, pending }, press: { kind: "wait", waiting: pending !== null } }
}

const toggledWait: Waiting = (pending, intent) => (waitsFor(pending, intent) ? null : intent)

const askedWait: Waiting = (_, intent) => intent

function outlived(pending: Intent | null, chosenChannel: Channel): Intent | null {
  return pending?.channel === chosenChannel ? null : pending
}

function shown(state: VoteChosen, view: View): VoteChosen {
  return { ...state, view, fallback: readsVote(view.color) ? state.fallback : view.color }
}

function applied(offer: Offer, view: View, vote: VoteId): View {
  switch (offer.channel) {
    case "color":
      return viewWithScrutin(offer.choice, view.layout, vote)
    case "layout":
      return viewWithScrutin(view.color, offer.choice, vote)
  }
}

function pickedView(view: View, pending: Intent | null, vote: VoteId): View {
  if (pending === null) return viewWithScrutin(VOTE_COLOR, view.layout, vote)
  switch (pending.channel) {
    case "color":
      return viewWithScrutin(pending.choice, view.layout, vote)
    case "layout":
      return viewWithScrutin(view.color, pending.choice, vote)
  }
}
