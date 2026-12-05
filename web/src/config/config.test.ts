import assert from "node:assert/strict"
import { mock, test } from "node:test"
import { createConfigStore, keyHelp, type Config } from "./config.ts"

function memoryStorage(initial: string | null = null) {
  let value = initial
  return {
    getItem: () => value,
    setItem: (_: string, next: string) => {
      value = next
    },
    removeItem: () => {
      value = null
    },
    saved: () => value,
  }
}

test("missing keys take their default, saved values survive a reload", () => {
  const storage = memoryStorage()
  const store = createConfigStore(storage)
  assert.equal(store.get().preview.holdMs, 200)
  assert.deepEqual(store.save('{ "preview": { "holdMs": 300 } }'), { ok: true, config: store.get(), persisted: true })
  assert.equal(store.get().preview.speedWindowMs, 100)
  assert.equal(createConfigStore(storage).get().preview.holdMs, 300)
})

test("invalid JSON, unknown keys and wrong values are reported and nothing is applied", () => {
  const store = createConfigStore(memoryStorage())
  const before = store.get()
  const broken = store.save("{ preview: }")
  assert.equal(broken.ok, false)
  const wrong = store.save('{ "preview": { "openSpeedPxPerS": "fast", "speedWindowMs": 1.5, "holdMs": -1, "extra": true, "constructor": 1 }, "other": 1, "toString": 1 }')
  assert.deepEqual(wrong.ok ? [] : wrong.errors, [
    "other : clé inconnue",
    "toString : clé inconnue",
    "preview.extra : clé inconnue",
    "preview.constructor : clé inconnue",
    "preview.openSpeedPxPerS doit être un entier entre 0 et 2000",
    "preview.speedWindowMs doit être un entier entre 0 et 2000",
    "preview.holdMs doit être un entier entre 0 et 2000",
  ])
  assert.equal(store.get(), before)
})

test("decimal options take fractions within their range", () => {
  const store = createConfigStore(memoryStorage())
  assert.equal(store.save('{ "zoom": { "scrollRate": 0.0035 } }').ok, true)
  assert.equal(store.get().zoom.scrollRate, 0.0035)
  const wrong = store.save('{ "zoom": { "scrollRate": 1, "pinchRate": "0.01" } }')
  assert.deepEqual(wrong.ok ? [] : wrong.errors, [
    "zoom.scrollRate doit être un nombre entre 0 et 0.02",
    "zoom.pinchRate doit être un nombre entre 0 et 0.1",
  ])
  assert.equal(store.get().zoom.scrollRate, 0.0035)
})

test("saving keeps unchanged branches identical so only affected readers update", () => {
  const store = createConfigStore(memoryStorage())
  const before = store.get()
  let notified = 0
  store.subscribe(() => notified++)
  store.save(store.text())
  assert.equal(store.get(), before)
  assert.equal(notified, 0)
  store.save('{ "preview": { "holdMs": 300 } }')
  assert.notEqual(store.get().preview, before.preview)
  assert.equal(store.get().zoom, before.zoom)
  assert.equal(notified, 1)
})

test("a corrupt saved config falls back to the defaults", () => {
  const store = createConfigStore(memoryStorage('{ "preview": { "holdMs": "long" } }'))
  assert.equal(store.get().preview.holdMs, 200)
})

test("reset forgets the saved config", () => {
  const storage = memoryStorage()
  const store = createConfigStore(storage)
  store.save('{ "preview": { "holdMs": 300 } }')
  store.reset()
  assert.equal(store.get().preview.holdMs, 200)
  assert.equal(storage.saved(), null)
})

test("a config that cannot be stored still applies and says so", () => {
  const full = {
    getItem: () => null,
    setItem: () => {
      throw new DOMException("full", "QuotaExceededError")
    },
    removeItem: () => {},
  }
  for (const storage of [full, null]) {
    const store = createConfigStore(storage)
    assert.deepEqual(store.save('{ "preview": { "holdMs": 300 } }'), { ok: true, config: store.get(), persisted: false })
    assert.equal(store.get().preview.holdMs, 300)
  }
})

function keyedStorage(entries: Record<string, string> = {}) {
  const items = new Map(Object.entries(entries))
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value)
    },
    removeItem: (key: string) => {
      items.delete(key)
    },
    items,
  }
}

function options(config: Config): { readonly path: readonly [string, string]; readonly value: number | boolean }[] {
  return Object.entries(config).flatMap(([group, values]) => Object.entries(values).map(([option, value]) => ({ path: [group, option] as const, value })))
}

test("the settings live under the key earlier visits saved them to", () => {
  const storage = keyedStorage({ "lcdg:config": '{ "preview": { "holdMs": 300 } }' })
  const store = createConfigStore(storage)
  assert.equal(store.get().preview.holdMs, 300)
  store.save('{ "zoom": { "tapWaitMs": 250 } }')
  assert.deepEqual([...storage.items.keys()], ["lcdg:config"])
  assert.equal(createConfigStore(storage).get().zoom.tapWaitMs, 250)
})

test("every option explains in the settings panel what it does, with its range and its default", () => {
  const config = createConfigStore(null).get()
  const all = options(config)
  assert.ok(all.length > 0)
  for (const { path, value } of all) {
    const help = keyHelp(path)
    const name = path.join(".")
    assert.equal(help.kind, "option", name)
    assert.ok(help.description.length > 40, `${name} needs an explanation`)
    assert.match(help.expected, /entre|true ou false/)
    assert.equal(help.fallback, value, name)
  }
})

test("the settings panel names a group, and has no help for keys outside the options", () => {
  assert.deepEqual(keyHelp(["zoom"]), { kind: "group" })
  assert.deepEqual(keyHelp(["zoom", "speed"]), { kind: "unknown" })
  assert.deepEqual(keyHelp(["preview", "holdMs", "more"]), { kind: "unknown" })
})

test("the distance under which an address is checked in the electoral list can be set", () => {
  const store = createConfigStore(null)
  assert.equal(store.save('{ "address": { "boundaryMeters": 0 } }').ok, true)
  assert.equal(store.get().address.boundaryMeters, 0)
})

test("a finger tap waits from nothing up to a second, and a held double tap doubles the zoom every 10 px at least", () => {
  const store = createConfigStore(null)
  assert.equal(store.save('{ "zoom": { "tapWaitMs": 0, "oneFingerPxPerDoubling": 10 } }').ok, true)
  assert.equal(store.save('{ "zoom": { "tapWaitMs": 1000, "oneFingerPxPerDoubling": 1000 } }').ok, true)
  const wrong = store.save('{ "zoom": { "tapWaitMs": 1001, "oneFingerPxPerDoubling": 9 } }')
  assert.deepEqual(wrong.ok ? [] : wrong.errors, ["zoom.tapWaitMs doit être un entier entre 0 et 1000", "zoom.oneFingerPxPerDoubling doit être un entier entre 10 et 1000"])
  assert.deepEqual([store.get().zoom.tapWaitMs, store.get().zoom.oneFingerPxPerDoubling], [1000, 1000])
})

test("the panel's text is the current config, as JSON to edit", () => {
  const store = createConfigStore(null)
  store.save('{ "preview": { "holdMs": 300 } }')
  assert.deepEqual(JSON.parse(store.text()), store.get())
})

test("a listener that unsubscribed hears of no further change", () => {
  const store = createConfigStore(null)
  let heard = 0
  const unsubscribe = store.subscribe(() => heard++)
  store.save('{ "preview": { "holdMs": 300 } }')
  unsubscribe()
  store.save('{ "preview": { "holdMs": 400 } }')
  assert.equal(heard, 1)
})

test("reset says whether the saved config could be forgotten, and reports why not", () => {
  const denied = new DOMException("denied", "SecurityError")
  const stuck = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {
      throw denied
    },
  }
  const warn = mock.method(console, "warn", () => {})
  try {
    assert.deepEqual(createConfigStore(keyedStorage()).reset(), { persisted: true })
    assert.deepEqual(createConfigStore(null).reset(), { persisted: true })
    assert.deepEqual(createConfigStore(stuck).reset(), { persisted: false })
    assert.deepEqual(
      warn.mock.calls.map(call => call.arguments),
      [["lcdg:config not saved", denied]],
    )
  } finally {
    warn.mock.restore()
  }
})

test("a storage that cannot be read gives the defaults, and only a corrupt saved config is reported, with each of its errors", () => {
  const warn = mock.method(console, "warn", () => {})
  try {
    const unreadable = {
      getItem: () => {
        throw new DOMException("denied", "SecurityError")
      },
      setItem: () => {},
      removeItem: () => {},
    }
    assert.equal(createConfigStore(unreadable).get().preview.holdMs, 200)
    assert.equal(createConfigStore(keyedStorage()).get().preview.holdMs, 200)
    assert.equal(warn.mock.callCount(), 0)
    createConfigStore(keyedStorage({ "lcdg:config": '{ "preview": { "holdMs": "long" }, "extra": 1 }' }))
    assert.deepEqual(
      warn.mock.calls.map(call => call.arguments),
      [["lcdg:config ignored: extra : clé inconnue; preview.holdMs doit être un entier entre 0 et 2000"]],
    )
  } finally {
    warn.mock.restore()
  }
})

test("inertia is switched on or off by a boolean only, and its two half-lives run from 10 ms to a second", () => {
  const store = createConfigStore(null)
  assert.equal(store.get().zoom.inertia, true)
  assert.equal(store.save('{ "zoom": { "inertia": false, "inertiaHalfLifeMs": 10, "pinchInertiaHalfLifeMs": 1000 } }').ok, true)
  assert.deepEqual([store.get().zoom.inertia, store.get().zoom.inertiaHalfLifeMs, store.get().zoom.pinchInertiaHalfLifeMs], [false, 10, 1000])
  const wrong = store.save('{ "zoom": { "inertia": "true", "inertiaHalfLifeMs": 9, "pinchInertiaHalfLifeMs": 1001 } }')
  assert.deepEqual(wrong.ok ? [] : wrong.errors, [
    "zoom.inertia doit être true ou false",
    "zoom.inertiaHalfLifeMs doit être un entier entre 10 et 1000",
    "zoom.pinchInertiaHalfLifeMs doit être un entier entre 10 et 1000",
  ])
  assert.equal(store.save('{ "zoom": { "inertia": 0 } }').ok, false)
  assert.equal(store.get().zoom.inertia, false)
})

test("a decimal option takes the bounds of its range, not a hair past them", () => {
  const store = createConfigStore(null)
  assert.equal(store.save('{ "zoom": { "scrollRate": 0, "pinchRate": 0.1 } }').ok, true)
  assert.equal(store.save('{ "zoom": { "scrollRate": 0.02 } }').ok, true)
  const wrong = store.save('{ "zoom": { "scrollRate": -0.0001, "pinchRate": 0.1001 } }')
  assert.deepEqual(wrong.ok ? [] : wrong.errors, ["zoom.scrollRate doit être un nombre entre 0 et 0.02", "zoom.pinchRate doit être un nombre entre 0 et 0.1"])
})

test("text that is not JSON is reported with the parser's reason", () => {
  const broken = createConfigStore(null).save("{ preview: }")
  assert.equal(broken.ok, false)
  const [message, ...more] = broken.errors
  assert.match(message ?? "", /^JSON invalide : \S/)
  assert.deepEqual(more, [])
})

test("a config or a group of options that is not an object is reported and nothing is applied", () => {
  const store = createConfigStore(null)
  const before = store.get()
  const group = store.save('{ "preview": 3, "zoom": { "inertia": false } }')
  assert.deepEqual(group.ok ? [] : group.errors, ["preview doit être un objet"])
  const whole = store.save("[1]")
  assert.deepEqual(whole.ok ? [] : whole.errors, ["La configuration doit être un objet"])
  assert.equal(store.get(), before)
})

test("the settings panel has no help for a name the options inherit from JavaScript", () => {
  assert.deepEqual(keyHelp(["toString"]), { kind: "unknown" })
  assert.deepEqual(keyHelp(["zoom", "constructor"]), { kind: "unknown" })
  assert.deepEqual(keyHelp(["zoom", "speed", "more"]), { kind: "unknown" })
})
