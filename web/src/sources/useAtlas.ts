import { useEffect, useState } from "react"
import { askAtlas, atlasLoad, type AtlasCache, type AtlasLoad } from "./atlas.ts"

export function useAtlas(cache: AtlasCache, wanted: boolean): AtlasLoad {
  const [, setLoads] = useState(0)
  useEffect(() => askAtlas(cache, wanted, () => setLoads(count => count + 1)), [cache, wanted])
  return atlasLoad(cache, wanted)
}
