import { CopyButton } from "../copy/CopyButton.tsx"

export type EmbedPlace = "sheet" | "figure"

const WORDING = {
  sheet: { className: "embed-copy", label: "Intégrer", done: "Copié", title: "Copier le code d'intégration" },
  figure: { className: "zoom-button text", label: "Intégrer cette vue", done: "Code copié", title: "Copier le code à coller dans une page web pour y montrer cette vue" },
} as const satisfies Record<EmbedPlace, { className: string; label: string; done: string; title: string }>

export function EmbedButton({ code, place }: { code: () => string; place: EmbedPlace }) {
  return (
    <CopyButton
      {...WORDING[place]}
      text={code}
      fieldLabel="Code d'intégration"
      icon={
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5" />
        </svg>
      }
    />
  )
}
