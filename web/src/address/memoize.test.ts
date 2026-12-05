import assert from "node:assert/strict"
import { test } from "node:test"
import { memoize, memoizeRecent } from "./memoize.ts"

test("a load is shared while it lives and retried once it has failed", async () => {
  let attempts = 0
  const load = memoize((key: string) => {
    attempts++
    if (attempts === 1) return Promise.reject(new Error("offline"))
    return Promise.resolve(`${key} ${attempts}`)
  })
  await assert.rejects(load("a"))
  const pending = load("a")
  assert.equal(load("a"), pending)
  assert.equal(await pending, "a 2")
  assert.equal(await load("a"), "a 2")
  assert.equal(await load("b"), "b 3")
})

test("a load kept among the recent ones is shared, and the one least recently asked for is dropped past the limit", async () => {
  const loads: string[] = []
  const load = memoizeRecent(2)((key: string) => {
    loads.push(key)
    return Promise.resolve(key)
  })
  const a = load("a")
  await load("b")
  assert.equal(load("a"), a)
  await load("c")
  assert.equal(load("a"), a)
  await load("b")
  assert.deepEqual(loads, ["a", "b", "c", "b"])
})

test("a recent load that failed is retried", async () => {
  let attempts = 0
  const load = memoizeRecent(2)(() => {
    attempts++
    return attempts === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(attempts)
  })
  await assert.rejects(load("a"))
  assert.equal(await load("a"), 2)
  assert.equal(await load("a"), 2)
})

test("a recent load dropped while pending and then failing leaves the newer load of its key in place", async () => {
  const rejections: ((error: Error) => void)[] = []
  let attempts = 0
  const load = memoizeRecent(1)((key: string) => {
    attempts++
    return attempts === 1 ? new Promise<string>((_, reject) => rejections.push(reject)) : Promise.resolve(`${key} ${attempts}`)
  })
  const first = load("a")
  await load("b")
  const newer = load("a")
  rejections[0]?.(new Error("offline"))
  await assert.rejects(first)
  assert.equal(load("a"), newer)
})
