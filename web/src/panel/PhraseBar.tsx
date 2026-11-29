import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react"
import type { FixedWord, MenuWord, Phrase, PhraseOption } from "./phrase.ts"
import type { Offer } from "./rows.ts"

type SlotKey = keyof Phrase

type Props = { phrase: Phrase; onPick: (offer: Offer) => void }

const MENU_MARGIN = 8

export function PhraseBar({ phrase, onPick }: Props) {
  const [open, setOpen] = useState<SlotKey | null>(null)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open === null) return
    const close = (e: PointerEvent) => {
      if (e.target instanceof Node && root.current?.contains(e.target)) return
      setOpen(null)
    }
    document.addEventListener("pointerdown", close)
    return () => document.removeEventListener("pointerdown", close)
  }, [open])

  const slot = (key: SlotKey, word: MenuWord | FixedWord, after: string) =>
    word.kind === "fixed" ? (
      <span className="phrase-slot">
        <span className="phrase-fixed">{word.word}</span>
        {after}
      </span>
    ) : (
      <MenuSlot
        word={word}
        after={after}
        open={open === key}
        onToggle={() => setOpen(open === key ? null : key)}
        onClose={() => setOpen(null)}
        onPick={onPick}
      />
    )

  return (
    <div className="phrase" role="group" aria-label="Réglages de la vue" ref={root}>
      Les députés {slot("layout", phrase.layout, ",")} rangés {phrase.rank.kind === "menu" && "par "}
      {slot("rank", phrase.rank, ",")} colorés selon {slot("color", phrase.color, ".")}
    </div>
  )
}

type SlotProps = { word: MenuWord; after: string; open: boolean; onToggle: () => void; onClose: () => void; onPick: (offer: Offer) => void }

function MenuSlot({ word, after, open, onToggle, onClose, onPick }: SlotProps) {
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = menu.current
    if (!open || !element) return
    keepInStage(element)
    const items = enabledItems(element)
    const first = items.find(item => item.getAttribute("aria-checked") === "true") ?? items[0]
    first?.focus({ preventScroll: true })
  }, [open])

  const close = () => {
    onClose()
    button.current?.focus()
  }

  const pick = (offer: Offer) => {
    close()
    onPick(offer)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault()
      close()
      return
    }
    const items = menu.current ? enabledItems(menu.current) : []
    const at = items.findIndex(item => item === document.activeElement)
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key]
    if (next === undefined || items.length === 0) return
    e.preventDefault()
    items[(next + items.length) % items.length]?.focus()
  }

  return (
    <span className="phrase-slot">
      <button
        ref={button}
        type="button"
        className={word.asked ? "phrase-word asked" : "phrase-word"}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${word.title} : ${word.word}`}
        onClick={onToggle}
      >
        {word.word}
      </button>
      {after}
      {open && (
        <>
          <button type="button" className="phrase-back" tabIndex={-1} aria-label="Fermer le menu" onClick={close} />
          <div className="phrase-menu" role="menu" aria-label={word.title} ref={menu} onKeyDown={onKeyDown}>
            <p className="phrase-menu-title">{word.title}</p>
            {word.options.map(option => (
              <OptionItem key={option.label} option={option} onPick={pick} />
            ))}
          </div>
        </>
      )}
    </span>
  )
}

function OptionItem({ option, onPick }: { option: PhraseOption; onPick: (offer: Offer) => void }) {
  return (
    <button
      type="button"
      className="phrase-option"
      role="menuitemradio"
      aria-checked={option.kind === "offer" && option.checked}
      disabled={option.kind === "off"}
      onClick={option.kind === "offer" ? () => onPick(option.offer) : undefined}
    >
      <span>{option.label}</span>
      {option.why !== null && <span className="phrase-why">{option.why}</span>}
    </button>
  )
}

function enabledItems(menu: HTMLElement): HTMLButtonElement[] {
  return [...menu.querySelectorAll<HTMLButtonElement>("[role=menuitemradio]:not(:disabled)")]
}

function keepInStage(menu: HTMLElement) {
  menu.style.translate = ""
  const stage = menu.closest(".stage")
  if (!stage) return
  const box = menu.getBoundingClientRect()
  const area = stage.getBoundingClientRect()
  const shift = Math.max(area.left + MENU_MARGIN - box.left, Math.min(0, area.right - MENU_MARGIN - box.right))
  if (shift !== 0) menu.style.translate = `${shift}px 0`
}
