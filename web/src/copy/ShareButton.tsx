import { useEffect, useState } from "react"
import { copyText } from "./clipboard.ts"
import { afterCopy, afterShare, buttonLabels, fieldLabel, shareLink, type ShareState, type ShareTarget } from "./share.ts"

const COPIED_MS = 1500

// `embed`, on the computer only, puts "Intégrer cette vue" beside the share; a copy refused shows the text to copy in place of both.
export function ShareButton({ target, embed }: { target: () => ShareTarget; embed: (() => string) | null }) {
  const [state, setState] = useState<ShareState>({ kind: "ready" })

  useEffect(() => {
    if (state.kind !== "copied") return
    const timeout = setTimeout(() => setState({ kind: "ready" }), COPIED_MS)
    return () => clearTimeout(timeout)
  }, [state])

  const share = () => {
    const shared = target()
    const sheet = "share" in navigator ? (data: ShareData) => navigator.share(data) : undefined
    void shareLink(shared, { share: sheet, clipboard: navigator.clipboard }).then(outcome => {
      const next = afterShare(shared.url, outcome)
      if (next) setState(next)
    })
  }

  const copyEmbed = (code: string) => {
    void copyText(code, navigator.clipboard).then(outcome => setState(afterCopy("embed", code, outcome)))
  }

  if (state.kind === "failed")
    return (
      <input
        className="copy-field"
        readOnly
        value={state.text}
        aria-label={fieldLabel(state.what)}
        autoFocus
        onFocus={e => {
          e.currentTarget.select()
          e.currentTarget.scrollLeft = 0
        }}
        onBlur={() => setState({ kind: "ready" })}
      />
    )

  const labels = buttonLabels(state)
  return (
    <div className="share-row">
      <button type="button" className="share-button" onClick={share}>
        <svg className="share-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6" />
        </svg>
        {labels.share}
      </button>
      {embed && (
        <button type="button" className="share-button" title="Copier le code à coller dans une page web pour y montrer cette vue" onClick={() => copyEmbed(embed())}>
          <svg className="share-icon" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5" />
          </svg>
          {labels.embed}
        </button>
      )}
    </div>
  )
}
