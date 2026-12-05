import type { Person } from "../data/person.ts"
import type { DeputyId } from "../data/deputyId.ts"
import type { IsoDate } from "../data/isoDate.ts"
import type { LegendValue, SideLegend } from "../layout/sideLegend.ts"
import { sentenceText, summary } from "../panel/summary.ts"
import { longDate, numberFormat } from "../profile/format.ts"
import { readsVote, shownView, type View } from "../view/view.ts"
import { voteTitle, type Vote, type VoteIndex } from "../votes/votes.ts"
import type { Drawing } from "./drawn.ts"
import type { Shared } from "./query.ts"

export type Named = Pick<Person, "first_name" | "last_name">

export type TextData = { readonly votes: VoteIndex; readonly people: ReadonlyMap<DeputyId, Named>; readonly generated: IsoDate | null; readonly drawing: Drawing }

export type MetaTexts = { readonly title: string; readonly description: string; readonly imageAlt: string }

// Past some 200 characters a link preview cuts the description wherever it falls.
export const DESCRIPTION_LIMIT = 200

type Entry = { readonly text: string; readonly count: number }

const PLAIN_LEAD = "Les députés de l'Assemblée nationale"

const ALWAYS_KEPT = Number.MAX_SAFE_INTEGER

export function viewPhrase(view: View, vote: Vote | null): string {
  return summary(view, { number: vote?.number ?? null }).map(sentenceText).join(" · ")
}

export function metaTexts({ view, deputy }: Shared, { votes, people, generated, drawing }: TextData, legend: SideLegend | null): MetaTexts {
  const { scrutin } = shownView(view)
  const vote = scrutin === null ? null : (votes.byId.get(scrutin) ?? null)
  const person = deputy === null ? null : (people.get(deputy) ?? null)
  const name = person && `${person.first_name} ${person.last_name}`
  const ring = deputy !== null && name !== null && drawing.kind === "known" && drawing.drawn(deputy, vote) ? `Un cercle désigne ${name}` : null
  const phrase = viewPhrase(view, vote)
  const entries = legend === null ? [] : legendEntries(legend)
  if (vote === null) {
    const date = generated && `Données au ${longDate(generated)}`
    return { title: joined([name, phrase]), description: fitted(entries, counts => joined([counts, PLAIN_LEAD, date])), imageAlt: joined([phrase, date, ring]) }
  }
  const title = voteTitle(vote)
  const date = `${votes.labels.kind[vote.kind]} du ${longDate(vote.date)}`
  const outcome = votes.labels.result[vote.result]
  const [color, layout] = summary(view, { number: vote.number })
  const colorNamesVote = readsVote(view.color)
  return {
    title: joined([name, title]),
    description: fitted(entries, (counts, whole) => joined([outcome, counts, date, whole || !colorNamesVote ? sentenceText(color) : null, sentenceText(layout)])),
    imageAlt: joined([phrase, title, date, outcome, ring]),
  }
}

export function legendEntries(legend: SideLegend): readonly Entry[] {
  switch (legend.kind) {
    case "values":
      return [...legend.values.map(valueEntry), ...(legend.emptySeats ? [{ text: `${legend.emptySeats.count} ${legend.emptySeats.label}`, count: legend.emptySeats.count }] : [])]
    case "vote":
      return [...legend.cast, ...(legend.unvoiced?.parts ?? [])].map(valueEntry)
    case "ramp": {
      const { min, max, mean, unit, missing } = legend.legend
      const suffix = unit ? ` ${unit}` : ""
      const number = (value: number) => numberFormat.format(value)
      return [
        { text: `${number(min)} à ${number(max)}${suffix}`, count: ALWAYS_KEPT },
        { text: `${number(mean)}${suffix} en moyenne`, count: ALWAYS_KEPT },
        ...(missing > 0 ? [{ text: `${missing} non renseigné${missing > 1 ? "s" : ""}`, count: missing }] : []),
      ]
    }
  }
}

function valueEntry({ count, brief }: LegendValue): Entry {
  return { text: `${count} ${brief}`, count }
}

// The largest entries are kept, in the legend's order; a vote colouring the figure is named by the title already.
function fitted(entries: readonly Entry[], describe: (counts: string | null, whole: boolean) => string): string {
  if (entries.length === 0) return describe(null, true)
  const full = describe(listed(entries), true)
  if (full.length <= DESCRIPTION_LIMIT) return full
  const largest = entries.toSorted((a, b) => b.count - a.count)
  for (let kept = entries.length; kept > 0; kept--) {
    const shown = new Set(largest.slice(0, kept))
    const counts = listed(entries.filter(entry => shown.has(entry)))
    const text = describe(kept < entries.length ? `${counts}, …` : counts, false)
    if (text.length <= DESCRIPTION_LIMIT) return text
  }
  return describe(null, false)
}

function listed(entries: readonly Entry[]): string {
  return entries.map(entry => entry.text).join(", ")
}

function joined(parts: readonly (string | null)[]): string {
  return parts.filter(part => part !== null).join(" · ")
}
