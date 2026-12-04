import { copyText, type Copy } from "./clipboard.ts"

export type Shared = "shared" | "copied" | "failed" | "aborted"

export type ShareTarget = { readonly title: string; readonly text: string; readonly url: string }

export type Sharing = {
  readonly share: ((data: ShareData) => Promise<void>) | undefined
  readonly clipboard: Pick<Clipboard, "writeText"> | undefined
}

// The share sheet may be missing (most computers) or refuse; the link is then copied. Closing the sheet is the person's choice, not a failure.
export function shareLink(target: ShareTarget, { share, clipboard }: Sharing): Promise<Shared> {
  const copied = () => copyText(target.url, clipboard)
  if (share === undefined) return copied()
  return share({ title: target.title, text: target.text, url: target.url }).then(
    (): Shared => "shared",
    (error: unknown) => (error instanceof DOMException && error.name === "AbortError" ? "aborted" : copied()),
  )
}

export type Copied = "link" | "embed"

export type ShareState = { readonly kind: "ready" } | { readonly kind: "copied"; readonly what: Copied } | { readonly kind: "failed"; readonly what: Copied; readonly text: string }

export function afterCopy(what: Copied, text: string, outcome: Copy): ShareState {
  return outcome === "copied" ? { kind: "copied", what } : { kind: "failed", what, text }
}

// Shared through the sheet or closed by the person: nothing to show.
export function afterShare(url: string, outcome: Shared): ShareState | null {
  return outcome === "copied" || outcome === "failed" ? afterCopy("link", url, outcome) : null
}

const FIELD_LABELS: { readonly [W in Copied]: string } = {
  link: "Lien de cette vue, à copier",
  embed: "Code d'intégration de cette vue, à copier",
}

export function fieldLabel(what: Copied): string {
  return FIELD_LABELS[what]
}

type ButtonLabels = { readonly share: string; readonly embed: string }

const AT_REST: ButtonLabels = { share: "Partager cette vue", embed: "Intégrer cette vue" }

const COPIED_LABELS: { readonly [W in Copied]: ButtonLabels } = {
  link: { ...AT_REST, share: "Lien copié" },
  embed: { ...AT_REST, embed: "Code copié" },
}

export function buttonLabels(state: Exclude<ShareState, { readonly kind: "failed" }>): ButtonLabels {
  return state.kind === "copied" ? COPIED_LABELS[state.what] : AT_REST
}
