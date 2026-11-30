import type { FeatureKey } from "../data/features.ts"
import { refusalOf, type FormName, type LayoutChoice } from "../forms/registry.ts"
import type { ColorChoice } from "../paint/registry.ts"
import { longDate } from "../profile/format.ts"
import type { Positional, Source } from "../sources/shapes.ts"
import { readsVote, type View } from "../view/view.ts"
import { rowKey, type Offer, type Row } from "./rows.ts"
import type { Intent } from "./viewState.ts"

export type PhraseOption =
  | { readonly kind: "offer"; readonly label: string; readonly why: string | null; readonly checked: boolean; readonly offer: Offer }
  | { readonly kind: "off"; readonly label: string; readonly why: string }

export type MenuWord = { readonly kind: "menu"; readonly title: string; readonly word: string; readonly asked: boolean; readonly options: readonly PhraseOption[] }

export type FixedWord = { readonly kind: "fixed"; readonly title: string; readonly word: string }

export type Phrase = { readonly layout: MenuWord; readonly rank: MenuWord | FixedWord; readonly color: MenuWord }

export type PhraseVote = { readonly date: string | null }

export type PhraseInputs = { readonly view: View; readonly rows: readonly Row[]; readonly pending: Intent | null; readonly vote: PhraseVote | null }

type Words = { readonly rank: string; readonly color: string }

const LAYOUT_WORDS: { readonly [F in FormName]: string } = { hemicycle: "dans l'hémicycle", columns: "en colonnes", halfRings: "en demi-cercle", map: "sur la carte" }

const FORM_NAMES: readonly FormName[] = ["hemicycle", "columns", "halfRings", "map"]

const SHORT_NOUNS: ReadonlyMap<string, string> = new Map<FeatureKey, string>([["deputies/init.csv:group", "groupe"]])

const RANK_TITLE = "Rangés par"
const EACH_IN_PLACE: { readonly [K in Positional["kind"]]: string } = { seat: "chacun à sa place", place: "chacun dans sa circonscription" }
const ASKED = "leur vote ?"
const SAME_VOTE = "ce vote"
const CHOOSE_VOTE = "à choisir dans la liste des votes"
const LAYOUT_WITH_VOTE = "selon un vote, à choisir dans la liste des votes"

export function phraseOf({ view, rows, pending, vote }: PhraseInputs): Phrase {
  const layout: LayoutChoice = pending?.channel === "layout" ? pending.choice : view.layout
  const color: ColorChoice = pending?.channel === "color" ? pending.choice : view.color
  const waitingWhy = (offer: Offer, why: string) => (vote === null && readsVote(offer.choice) ? why : null)
  const words = (source: Exclude<Source, Positional>) => wordsOf(source, vote)
  const rowsOf = (source: Source) => rows.filter(row => row.key === rowKey(source))
  const choosable = rows.flatMap(row => (row.source.kind === "seat" || row.source.kind === "place" ? [] : [{ row, source: row.source }]))
  const ranking = layout.picks.main

  const layoutOptions = FORM_NAMES.flatMap((form): PhraseOption[] => {
    const offer = [...rowsOf(ranking), ...rowsOf(color.of), ...rows].flatMap(row => row.layout.filter(o => o.choice.form === form)).at(0)
    if (offer === undefined) return []
    return [{ kind: "offer", label: LAYOUT_WORDS[form], why: waitingWhy(offer, LAYOUT_WITH_VOTE), checked: layout.form === form, offer }]
  })

  const rankOptions = choosable.map(({ row, source }): PhraseOption => {
    const label = words(source).rank
    const offer = row.layout.find(o => o.choice.form === layout.form)
    if (offer === undefined) return { kind: "off", label, why: refusalOf(layout.form, source) ?? `impossible ${LAYOUT_WORDS[layout.form]}` }
    return { kind: "offer", label, why: waitingWhy(offer, CHOOSE_VOTE), checked: row.key === rowKey(ranking), offer }
  })

  const colorOptions = rows.flatMap(row =>
    row.color.map((offer): PhraseOption => ({ kind: "offer", label: words(offer.choice.of).color, why: waitingWhy(offer, CHOOSE_VOTE), checked: row.key === rowKey(color.of), offer })),
  )

  const sameVote = ranking.kind === "vote" && color.of.kind === "vote"
  const askedRank = pending?.channel === "layout"
  const askedColor = pending?.channel === "color"
  return {
    layout: menu("Disposition", LAYOUT_WORDS[layout.form], false, layoutOptions),
    rank:
      ranking.kind === "seat" || ranking.kind === "place"
        ? { kind: "fixed", title: RANK_TITLE, word: EACH_IN_PLACE[ranking.kind] }
        : menu(RANK_TITLE, askedRank ? ASKED : words(ranking).rank, askedRank, rankOptions),
    color: menu("Colorés selon", askedColor ? ASKED : sameVote ? SAME_VOTE : words(color.of).color, askedColor, colorOptions),
  }
}

function menu(title: string, word: string, asked: boolean, options: readonly PhraseOption[]): MenuWord {
  return { kind: "menu", title, word, asked, options }
}

function wordsOf(source: Exclude<Source, Positional>, vote: PhraseVote | null): Words {
  switch (source.kind) {
    case "vote": {
      const said = vote?.date ? `leur vote du ${longDate(vote.date)}` : "leur vote"
      return { rank: said, color: said }
    }
    case "category":
    case "number": {
      const noun = SHORT_NOUNS.get(source.key) ?? source.title.toLocaleLowerCase("fr-FR")
      return { rank: noun, color: `leur ${noun}` }
    }
  }
}

export function phraseText({ layout, rank, color }: Phrase): string {
  return `Les députés ${layout.word}, rangés ${rank.kind === "menu" ? "par " : ""}${rank.word}, colorés selon ${color.word}.`
}
