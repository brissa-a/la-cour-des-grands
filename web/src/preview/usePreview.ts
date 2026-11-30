import { useSyncExternalStore } from "react"
import type { PreviewState, PreviewStore } from "./previewStore.ts"

export function usePreview(store: PreviewStore): PreviewState {
  return useSyncExternalStore(store.subscribe, store.get)
}
