export type RingKind = "selected" | "hovered"
export type Ring<I> = { readonly id: I; readonly kind: RingKind }

// A finger tap waiting to go off rings its deputy as a hover would, unless that deputy is already ringed.
export function ringsOf<I>(selected: I | null, hovered: I | null, waiting: I | null): readonly Ring<I>[] {
  const rings: Ring<I>[] = []
  if (selected !== null) rings.push({ id: selected, kind: "selected" })
  if (hovered !== null && hovered !== selected) rings.push({ id: hovered, kind: "hovered" })
  if (waiting !== null && waiting !== selected && waiting !== hovered) rings.push({ id: waiting, kind: "hovered" })
  return rings
}
