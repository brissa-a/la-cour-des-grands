import assert from "node:assert/strict"
import { test } from "node:test"
import { flagSettings, isSettingsShortcut, settingsAsked, settingsFlagged } from "./access.ts"

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  }
}

const refusing = {
  getItem: (): string | null => {
    throw new Error("blocked")
  },
  setItem: () => {
    throw new Error("blocked")
  },
  removeItem: () => {
    throw new Error("blocked")
  },
}

test("the settings button stays hidden until the browser is flagged, and the flag survives a reload until it is lifted", () => {
  const storage = memoryStorage()
  assert.equal(settingsFlagged(storage), false)
  assert.equal(flagSettings(storage, true), true)
  assert.equal(settingsFlagged(storage), true)
  assert.equal(flagSettings(storage, false), false)
  assert.equal(settingsFlagged(storage), false)
})

test("only the flag's own value shows the settings", () => {
  const storage = memoryStorage()
  storage.setItem("lcdg:settings", "true")
  assert.equal(settingsFlagged(storage), false)
  storage.setItem("lcdg:settings", "1")
  assert.equal(settingsFlagged(storage), true)
})

test("a browser that refuses storage hides the settings on load but still shows them for the session once asked", () => {
  assert.equal(settingsFlagged(refusing), false)
  assert.equal(flagSettings(refusing, true), true)
  assert.equal(flagSettings(refusing, false), false)
})

const press = { code: "KeyR", altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, repeat: false }

test("Alt+Shift+R, read by the key's place, is the shortcut, and no other combination nor a held key", () => {
  assert.equal(isSettingsShortcut(press), true)
  assert.equal(isSettingsShortcut({ ...press, code: "KeyT" }), false)
  assert.equal(isSettingsShortcut({ ...press, altKey: false }), false)
  assert.equal(isSettingsShortcut({ ...press, shiftKey: false }), false)
  assert.equal(isSettingsShortcut({ ...press, ctrlKey: true }), false)
  assert.equal(isSettingsShortcut({ ...press, metaKey: true }), false)
  assert.equal(isSettingsShortcut({ ...press, repeat: true }), false)
})

test("only the address's own #reglages fragment asks for the settings, where a phone has no keyboard for the shortcut", () => {
  assert.equal(settingsAsked("#reglages"), true)
  assert.equal(settingsAsked(""), false)
  assert.equal(settingsAsked("#"), false)
  assert.equal(settingsAsked("#reglages-x"), false)
  assert.equal(settingsAsked("#Reglages"), false)
})
