import { copyText } from "./clipboard.ts"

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
