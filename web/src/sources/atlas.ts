import type { Atlas } from "../data/constituencyMap.ts"

export type AtlasLoad = { readonly kind: "idle" | "loading" | "failed" } | { readonly kind: "ready"; readonly atlas: Atlas }

export type AtlasCache = {
  peek: () => Atlas | undefined
  failed: () => boolean
  load: () => Promise<Atlas>
}

const IDLE: AtlasLoad = { kind: "idle" }
const LOADING: AtlasLoad = { kind: "loading" }
const FAILED: AtlasLoad = { kind: "failed" }

export function createAtlasCache(fetchAtlas: () => Promise<Atlas>): AtlasCache {
  let loaded: Atlas | undefined
  let pending: Promise<Atlas> | null = null
  let failure = false
  return {
    peek: () => loaded,
    failed: () => failure,
    load: () => {
      if (pending) return pending
      failure = false
      const promise = fetchAtlas().then(atlas => {
        loaded = atlas
        return atlas
      })
      pending = promise
      promise.catch(() => {
        pending = null
        failure = true
      })
      return promise
    },
  }
}

// A failed load is tried again each time the map is wanted again, as a failed feature is; the rerender at once shows it loading, not still failed.
export function askAtlas(cache: AtlasCache, wanted: boolean, rerender: () => void): void {
  if (!wanted || cache.peek()) return
  cache.load().then(rerender, (error: unknown) => {
    console.error(error)
    rerender()
  })
  rerender()
}

export function atlasLoad(cache: AtlasCache, wanted: boolean): AtlasLoad {
  const atlas = cache.peek()
  if (atlas) return { kind: "ready", atlas }
  if (!wanted) return IDLE
  return cache.failed() ? FAILED : LOADING
}
