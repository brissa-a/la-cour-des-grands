import assert from "node:assert/strict"
import { test } from "node:test"
import type { Atlas } from "../data/constituencyMap.ts"
import { askAtlas, atlasLoad, createAtlasCache } from "./atlas.ts"

const ATLAS: Atlas = { map: new Map(), labels: new Map() }

const settled = () => new Promise(resolve => setImmediate(resolve))

function fetcher() {
  const landing: { resolve: (atlas: Atlas) => void; reject: (error: Error) => void }[] = []
  const fetchAtlas = () => new Promise<Atlas>((resolve, reject) => landing.push({ resolve, reject }))
  return { landing, fetchAtlas }
}

test("the map shows loading as soon as it is wanted, is fetched only then, once however often it is asked, and kept for every later time it is wanted", async () => {
  const { landing, fetchAtlas } = fetcher()
  const cache = createAtlasCache(fetchAtlas)
  let renders = 0
  const rerender = () => renders++
  askAtlas(cache, false, rerender)
  assert.equal(landing.length, 0)
  assert.deepEqual(atlasLoad(cache, false), { kind: "idle" })
  assert.deepEqual(atlasLoad(cache, true), { kind: "loading" })
  askAtlas(cache, true, rerender)
  askAtlas(cache, true, rerender)
  assert.equal(landing.length, 1)
  assert.deepEqual(atlasLoad(cache, true), { kind: "loading" })
  landing[0]?.resolve(ATLAS)
  await settled()
  assert.equal(renders, 4)
  assert.deepEqual(atlasLoad(cache, true), { kind: "ready", atlas: ATLAS })
  assert.deepEqual(atlasLoad(cache, false), { kind: "ready", atlas: ATLAS })
  askAtlas(cache, true, rerender)
  assert.equal(landing.length, 1)
  assert.equal(renders, 4)
})

test("a failed map is logged and told while the map is wanted, and fetched again, shown loading at once, when it is wanted again", async t => {
  const logged = t.mock.method(console, "error", () => undefined)
  const { landing, fetchAtlas } = fetcher()
  const cache = createAtlasCache(fetchAtlas)
  let renders = 0
  const rerender = () => renders++
  askAtlas(cache, true, rerender)
  const offline = new Error("offline")
  landing[0]?.reject(offline)
  await settled()
  assert.equal(renders, 2)
  assert.deepEqual(logged.mock.calls.map(call => call.arguments), [[offline]])
  assert.deepEqual(atlasLoad(cache, true), { kind: "failed" })
  assert.deepEqual(atlasLoad(cache, false), { kind: "idle" })
  askAtlas(cache, true, rerender)
  assert.equal(landing.length, 2)
  assert.equal(renders, 3)
  assert.deepEqual(atlasLoad(cache, true), { kind: "loading" })
  landing[1]?.resolve(ATLAS)
  await settled()
  assert.equal(renders, 4)
  assert.deepEqual(atlasLoad(cache, true), { kind: "ready", atlas: ATLAS })
})
