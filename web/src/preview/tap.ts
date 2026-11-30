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
