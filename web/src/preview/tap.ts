import type { DeputyId } from "../data/deputyId.ts"
import type { Card } from "./previewStore.ts"

export type TapOutcome<H> =
  | { readonly kind: "open"; readonly id: DeputyId }
  | { readonly kind: "peek"; readonly hit: H }
  | { readonly kind: "dismiss" }
  | { readonly kind: "close" }

export function wideTap<H extends { readonly id: DeputyId }>(hit: H | null, pointerType: string, shown: Card | null): TapOutcome<H> {
  if (pointerType !== "touch") return hit ? { kind: "open", id: hit.id } : { kind: "close" }
  if (!hit) return shown ? { kind: "dismiss" } : { kind: "close" }
  return shown?.via === "tap" && shown.id === hit.id ? { kind: "open", id: hit.id } : { kind: "peek", hit }
}

// On the phone the card sits in the reader at the bottom, mouse or finger alike; with a deputy sheet open, a tap moves it to the tapped deputy.
export function phoneTap<H extends { readonly id: DeputyId }>(hit: H | null, shown: Card | null, selected: DeputyId | null): TapOutcome<H> {
  if (!hit) return selected === null && shown?.visible === true ? { kind: "dismiss" } : { kind: "close" }
  return selected !== null || (shown?.visible === true && shown.id === hit.id) ? { kind: "open", id: hit.id } : { kind: "peek", hit }
}
