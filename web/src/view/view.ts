import type { ColorableFeature, FeatureKey } from "../data/features.ts"
import { DEFAULT_LAYOUT, defaultLayout, EXTRA_SLOTS, isDefaultLayout, layoutsOf, type ExtraSources, type LayoutChoice } from "../forms/registry.ts"
import { COLORINGS, DEFAULT_PAINT, isDefaultColoring, type ColorChoice } from "../paint/registry.ts"
import { SEAT, sourceKey, VOTE, type Positional, type Source, type VoteSource } from "../sources/shapes.ts"
import type { Param } from "../param.ts"
import { voteId, type VoteId } from "../votes/voteId.ts"

type Choice = ColorChoice | LayoutChoice

export type ReadsVote<C extends Choice> = C extends { readonly of: VoteSource } | { readonly picks: { readonly main: VoteSource } } ? C : never

export type Plain<C extends Choice> = Exclude<C, ReadsVote<C>>

export type PlainView = { readonly scrutin: null; readonly color: Plain<ColorChoice>; readonly layout: Plain<LayoutChoice> }

export type VoteView = { readonly scrutin: VoteId; readonly color: ColorChoice; readonly layout: LayoutChoice }

export type View = PlainView | VoteView

export type ParsedView = { readonly view: View; readonly fallback: Plain<ColorChoice>; readonly voteDropped: boolean }

export const HEMICYCLE: Plain<LayoutChoice> = { form: "hemicycle", picks: { main: SEAT } }

export const VOTE_COLOR: ReadsVote<ColorChoice> = { paint: "palette", of: VOTE }

export function mainOf(choice: Choice): Source {
  return "of" in choice ? choice.of : choice.picks.main
}

export function readsVote<C extends Choice>(choice: C): choice is ReadsVote<C> {
  return mainOf(choice).kind === "vote"
}

export function shownView(view: View): View {
  const { color, layout } = view
  return readsVote(color) || readsVote(layout) ? view : { scrutin: null, color, layout }
}

export function withoutScrutin(view: View, fallback: Plain<ColorChoice>): PlainView {
  const { color, layout } = view
  return { scrutin: null, color: readsVote(color) ? fallback : color, layout: readsVote(layout) ? HEMICYCLE : layout }
}

export function colorFor(feature: ColorableFeature): Plain<ColorChoice> | null {
  const choice = COLORINGS[DEFAULT_PAINT[feature.kind]](feature)
  return choice && !readsVote(choice) ? choice : null
}

export function defaultColoring(features: readonly ColorableFeature[], key: FeatureKey): Plain<ColorChoice> | null {
  const feature = features.find(f => f.key === key)
  return feature ? colorFor(feature) : null
}

export function isPositional(source: Source): source is Positional {
  return source.kind === SEAT.kind || source.kind === "place"
}

// A link names no chart for the deputies' own places: its layout tells which of them it draws.
export function parseView(read: (name: string) => string | null, features: readonly ColorableFeature[], defaultColor: Plain<ColorChoice>, positions: readonly Positional[]): ParsedView {
  const feature = (key: string | null) => features.find(f => f.key === key)
  const colorFeature = feature(read("color"))
  const askedColor = colorFeature ? colorFor(colorFeature) : null
  const fallback = askedColor ?? defaultColor
  const asked = read("vote") ?? ""
  const scrutin = voteId(asked)
  const chart = read("chart")
  const positional = positions.find(source => DEFAULT_LAYOUT[source.kind] === read("layout"))
  const main: Source = (scrutin && chart === VOTE.kind ? VOTE : feature(chart)) ?? positional ?? SEAT
  const extra: ExtraSources = Object.fromEntries(
    EXTRA_SLOTS.flatMap((slot): [string, ColorableFeature][] => {
      const picked = feature(read(slot))
      return picked ? [[slot, picked]] : []
    }),
  )
  const layout = layoutsOf(main, extra).find(choice => choice.form === read("layout")) ?? defaultLayout(main, extra) ?? HEMICYCLE
  const view: View =
    scrutin === null
      ? { scrutin, color: fallback, layout: readsVote(layout) ? HEMICYCLE : layout }
      : { scrutin, color: read("color") === VOTE.kind || (askedColor === null && !readsVote(layout)) ? VOTE_COLOR : fallback, layout }
  return { view, fallback, voteDropped: asked !== "" && scrutin === null }
}

export function viewParams(view: View, defaultColor: FeatureKey): readonly Param[] {
  const { color, layout } = view
  const picks: Readonly<Partial<Record<string, Source>>> = layout.picks
  const colorImplied = view.scrutin === null || readsVote(layout)
  const positional = isPositional(layout.picks.main)
  const layoutImplied = positional ? layout.form === HEMICYCLE.form : isDefaultLayout(layout)
  return [
    ["vote", view.scrutin],
    ["color", colorImplied && sourceKey(color.of) === defaultColor && isDefaultColoring(color) ? null : sourceKey(color.of)],
    ["chart", positional ? null : sourceKey(layout.picks.main)],
    ...EXTRA_SLOTS.map((slot): Param => {
      const picked = picks[slot]
      return [slot, picked ? sourceKey(picked) : null]
    }),
    ["layout", layoutImplied ? null : layout.form],
  ]
}
