const CHEVRONS = { left: "M14.5 6l-6 6 6 6", right: "M9.5 6l6 6-6 6", up: "M6 15l6-6 6 6" }

export function Chevron({ towards }: { towards: keyof typeof CHEVRONS }) {
  return (
    <svg className="chevron" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d={CHEVRONS[towards]} />
    </svg>
  )
}

export function CloseIcon({ size }: { size: number }) {
  return (
    <svg className="close-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

export function SearchIcon() {
  return (
    <svg className="search-icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="M20 20l-4.3-4.3" />
    </svg>
  )
}
