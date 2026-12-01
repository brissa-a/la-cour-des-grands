// The settings are for tuning, not for readers: their button shows only in a browser flagged by a key press.
// A hidden URL parameter would not hold, the server redirecting every link to its canonical form.
const FLAG = "lcdg:settings"

export type FlagStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">

type KeyPress = Pick<KeyboardEvent, "code" | "altKey" | "shiftKey" | "ctrlKey" | "metaKey" | "repeat">

export function settingsFlagged(storage: FlagStorage): boolean {
  try {
    return storage.getItem(FLAG) === "1"
  } catch {
    return false
  }
}

// Kept for the session when the browser refuses to store it.
export function flagSettings(storage: FlagStorage, shown: boolean): boolean {
  try {
    if (shown) storage.setItem(FLAG, "1")
    else storage.removeItem(FLAG)
  } catch {
    // Private browsing or blocked storage.
  }
  return shown
}

// Alt+Shift+R, by the key's place so that the Option key's characters on a Mac and the AZERTY layout read the same.
export function isSettingsShortcut({ code, altKey, shiftKey, ctrlKey, metaKey, repeat }: KeyPress): boolean {
  return code === "KeyR" && altKey && shiftKey && !ctrlKey && !metaKey && !repeat
}

// A phone has no keyboard for the shortcut: there the address's #reglages flags the browser, a fragment outliving the server's redirects.
export function settingsAsked(hash: string): boolean {
  return hash === "#reglages"
}
