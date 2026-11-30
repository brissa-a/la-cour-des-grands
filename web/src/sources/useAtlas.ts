import { useEffect, useState } from "react"
import type { ConstituencyCode } from "../address/codes.ts"
import { loadConstituencyMap, type Atlas } from "../data/constituencyMap.ts"
import type { ConstituencyLabel } from "../data/person.ts"
import type { ReadText } from "../data/source.ts"

export type AtlasLoad = { readonly kind: "idle" | "loading" | "failed" } | { readonly kind: "ready"; readonly atlas: Atlas }

const IDLE: AtlasLoad = { kind: "idle" }
const LOADING: AtlasLoad = { kind: "loading" }
const FAILED: AtlasLoad = { kind: "failed" }

export function useAtlas(read: ReadText, labels: ReadonlyMap<ConstituencyCode, ConstituencyLabel>, wanted: boolean): AtlasLoad {
  const [load, setLoad] = useState(IDLE)
  const asked = wanted && load.kind === "idle"

  useEffect(() => {
    if (!asked) return
    setLoad(LOADING)
    loadConstituencyMap(read).then(
      map => setLoad({ kind: "ready", atlas: { map, labels } }),
      (error: unknown) => {
        console.error(error)
        setLoad(FAILED)
      },
    )
  }, [asked, read, labels])

  return load
}
