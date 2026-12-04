import { useLayoutEffect, type RefObject } from "react"
import { pillCentreOnStage } from "./wholeView.ts"

// `beside`: on the computer, the controls and the left side of the legend's column, which the pill keeps clear of; on the phone the CSS centres it.
type Beside = { readonly controls: RefObject<HTMLElement | null>; readonly legendLeft: number | null }

type Props = { pillRef: RefObject<HTMLButtonElement | null>; label: string; shown: boolean; beside: Beside | null; onWhole: () => void }

export function WholeViewPill({ pillRef, label, shown, beside, onWhole }: Props) {
  useLayoutEffect(() => {
    const element = pillRef.current
    if (!element) return
    const stage = element.offsetParent
    if (!beside || !(stage instanceof HTMLElement)) {
      element.style.left = ""
      return
    }
    const centre = pillCentreOnStage({
      stageLeft: stage.getBoundingClientRect().left,
      stageWidth: stage.clientWidth,
      controlLefts: [...(beside.controls.current?.children ?? [])].map(control => control.getBoundingClientRect().left),
      legendLeft: beside.legendLeft,
      width: element.offsetWidth,
    })
    element.style.left = `${centre}px`
  })

  return (
    <button
      ref={pillRef}
      type="button"
      className={`whole-view${shown ? " shown" : ""}`}
      tabIndex={shown ? 0 : -1}
      onClick={onWhole}
      {...(shown ? { "data-obstacle": "" } : {})}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M9.5 3.5h3v3M12.5 3.5l-9 9M6.5 12.5h-3v-3" />
      </svg>
      {label}
    </button>
  )
}
