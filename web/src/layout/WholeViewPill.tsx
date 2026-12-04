import { useLayoutEffect, useRef, type RefObject } from "react"
import { pillCentre } from "./wholeView.ts"

// `beside`: on the computer, the controls and the left side of the legend's column, which the pill keeps clear of; on the phone the CSS centres it.
type Beside = { readonly controls: RefObject<HTMLElement | null>; readonly legendLeft: number | null }

type Props = { label: string; shown: boolean; beside: Beside | null; onWhole: () => void }

export function WholeViewPill({ label, shown, beside, onWhole }: Props) {
  const pill = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    const element = pill.current
    if (!element) return
    const stage = element.offsetParent
    if (!beside || !(stage instanceof HTMLElement)) {
      element.style.left = ""
      return
    }
    const origin = stage.getBoundingClientRect().left
    const controls = [...(beside.controls.current?.children ?? [])].map(control => control.getBoundingClientRect().left - origin)
    const lefts = beside.legendLeft === null ? controls : [...controls, beside.legendLeft]
    element.style.left = `${pillCentre({ left: 0, right: stage.clientWidth }, lefts, element.offsetWidth)}px`
  })

  return (
    <button ref={pill} type="button" className={`whole-view${shown ? " shown" : ""}`} tabIndex={shown ? 0 : -1} onClick={onWhole}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M9.5 3.5h3v3M12.5 3.5l-9 9M6.5 12.5h-3v-3" />
      </svg>
      {label}
    </button>
  )
}
