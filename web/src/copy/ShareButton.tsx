import { useEffect, useState } from "react"
import { shareLink, type ShareTarget } from "./share.ts"

const COPIED_MS = 1500

type State = { readonly kind: "ready" } | { readonly kind: "copied" } | { readonly kind: "failed"; readonly url: string }

export function ShareButton({ target }: { target: () => ShareTarget }) {
  const [state, setState] = useState<State>({ kind: "ready" })

  useEffect(() => {
    if (state.kind !== "copied") return
    const timeout = setTimeout(() => setState({ kind: "ready" }), COPIED_MS)
    return () => clearTimeout(timeout)
  }, [state])

  const share = () => {
    const shared = target()
    const sheet = "share" in navigator ? (data: ShareData) => navigator.share(data) : undefined
    void shareLink(shared, { share: sheet, clipboard: navigator.clipboard }).then(outcome => {
      if (outcome === "copied") setState({ kind: "copied" })
      else if (outcome === "failed") setState({ kind: "failed", url: shared.url })
    })
  }

  if (state.kind === "failed")
    return (
      <input
        className="copy-field"
        readOnly
        value={state.url}
        aria-label="Lien de cette vue, à copier"
        autoFocus
        onFocus={e => {
          e.currentTarget.select()
          e.currentTarget.scrollLeft = 0
        }}
        onBlur={() => setState({ kind: "ready" })}
      />
    )

  return (
    <button type="button" className="share-button" onClick={share}>
      <svg className="share-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6" />
      </svg>
      {state.kind === "copied" ? "Lien copié" : "Partager cette vue"}
    </button>
  )
}
