import type { PhraseOption } from "./phrase.ts"

type Pickable = Extract<PhraseOption, { kind: "offer" }>

export type MenuKey = { readonly kind: "close" } | { readonly kind: "focus"; readonly index: number } | { readonly kind: "none" }

export type Span = { readonly left: number; readonly right: number }

const NONE: MenuKey = { kind: "none" }

export function openingFocus(options: readonly PhraseOption[]): number | null {
  const pickable = pickableOf(options)
  return (pickable.find(({ option }) => option.checked) ?? pickable[0])?.index ?? null
}

export function menuKey(options: readonly PhraseOption[], focused: number | null, key: string): MenuKey {
  if (key === "Escape") return { kind: "close" }
  const pickable = pickableOf(options)
  const at = pickable.findIndex(({ index }) => index === focused)
  const next = { ArrowDown: (at + 1) % pickable.length, ArrowUp: Math.max(at, 0) - 1, Home: 0, End: -1 }[key]
  if (next === undefined) return NONE
  const target = pickable.at(next)
  return target === undefined ? NONE : { kind: "focus", index: target.index }
}

function pickableOf(options: readonly PhraseOption[]): readonly { readonly index: number; readonly option: Pickable }[] {
  return options.flatMap((option, index) => (option.kind === "offer" ? [{ index, option }] : []))
}

export function shiftInto(menu: Span, stage: Span, margin: number): number {
  return Math.max(stage.left + margin - menu.left, Math.min(0, stage.right - margin - menu.right))
}
