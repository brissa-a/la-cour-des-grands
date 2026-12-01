import type { LayoutChoice } from "../forms/registry.ts"
import type { ColorChoice } from "../paint/registry.ts"
import { readsVote, VOTE_COLOR, withoutScrutin, type ParsedView, type Plain, type PlainView, type ReadsVote, type View, type VoteView } from "../view/view.ts"
import type { VoteId } from "../votes/voteId.ts"
import type { Channel, Offer } from "./rows.ts"

export type Intent =
  | { readonly channel: "color"; readonly choice: ReadsVote<ColorChoice> }
  | { readonly channel: "layout"; readonly choice: ReadsVote<LayoutChoice> }

type Fallback = { readonly fallback: Plain<ColorChoice> }

export type NoVote = Fallback & { readonly kind: "none"; readonly view: PlainView; readonly pending: Intent | null }

export type VoteChosen = Fallback & { readonly kind: "chosen"; readonly view: VoteView }

export type ViewState = NoVote | VoteChosen

export type Opted = { readonly state: ViewState; readonly asksVote: boolean }

export function initialState({ view, fallback }: Pick<ParsedView, "view" | "fallback">): ViewState {
  return view.scrutin === null ? { kind: "none", view, fallback, pending: null } : { kind: "chosen", view, fallback }
}

export function chosenVote(state: ViewState): VoteId | null {
  return state.view.scrutin
}

export function pendingIntent(state: ViewState): Intent | null {
  return state.kind === "none" ? state.pending : null
}

export function opted(state: ViewState, offer: Offer): Opted {
  switch (state.kind) {
    case "chosen":
      return { state: shown(state.fallback, applied(offer, state.view)), asksVote: false }
    case "none":
      return optedWithoutVote(state, offer)
  }
}

export function picked(state: ViewState, vote: VoteId): VoteChosen {
  return shown(state.fallback, pickedView(state.view, pendingIntent(state), vote))
}

export function cleared(state: ViewState): NoVote {
  return { kind: "none", view: withoutScrutin(state.view, state.fallback), fallback: state.fallback, pending: null }
}

function optedWithoutVote(state: NoVote, offer: Offer): Opted {
  const { view, pending } = state
  switch (offer.channel) {
    case "color":
      if (readsVote(offer.choice)) return asked(state, { channel: "color", choice: offer.choice })
      return {
        state: { ...state, view: { scrutin: null, color: offer.choice, layout: view.layout }, fallback: offer.choice, pending: outlived(pending, "color") },
        asksVote: false,
      }
    case "layout":
      if (readsVote(offer.choice)) return asked(state, { channel: "layout", choice: offer.choice })
      return { state: { ...state, view: { scrutin: null, color: view.color, layout: offer.choice }, pending: outlived(pending, "layout") }, asksVote: false }
  }
}

function asked(state: NoVote, pending: Intent): Opted {
  return { state: { ...state, pending }, asksVote: true }
}

function outlived(pending: Intent | null, chosenChannel: Channel): Intent | null {
  return pending?.channel === chosenChannel ? null : pending
}

function shown(fallback: Plain<ColorChoice>, view: VoteView): VoteChosen {
  return { kind: "chosen", view, fallback: readsVote(view.color) ? fallback : view.color }
}

function applied(offer: Offer, view: VoteView): VoteView {
  switch (offer.channel) {
    case "color":
      return { ...view, color: offer.choice }
    case "layout":
      return { ...view, layout: offer.choice }
  }
}

function pickedView(view: View, pending: Intent | null, scrutin: VoteId): VoteView {
  if (pending === null) return { scrutin, color: VOTE_COLOR, layout: view.layout }
  switch (pending.channel) {
    case "color":
      return { scrutin, color: pending.choice, layout: view.layout }
    case "layout":
      return { scrutin, color: view.color, layout: pending.choice }
  }
}
