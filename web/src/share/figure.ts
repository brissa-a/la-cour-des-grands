import { memoize, type Memoize } from "../address/memoize.ts"
import type { Catalog } from "../data/catalog.ts"
import { loadConstituencyMap, type Atlas } from "../data/constituencyMap.ts"
import { deputiesOf, loadAssemblyTables, type Deputies } from "../data/deputies.ts"
import { createFeatureStore, type ColorableFeature } from "../data/features.ts"
import type { ReadText } from "../data/source.ts"
import { NO_HOLLOW } from "../forms/form.ts"
import { legendVoteOf, sideLegendOf, vacanciesOf, type SideLegend } from "../layout/sideLegend.ts"
import { colorWith } from "../paint/registry.ts"
import { holdersOn, placesOf } from "../sources/places.ts"
import { valueReadingOf } from "../sources/read.ts"
import { createFeatureCache, type FeatureValues } from "../sources/values.ts"
import { shownView, type View } from "../view/view.ts"
import { sittingOn } from "../votes/sitting.ts"
import { createVoteSource, type ReadVote } from "../votes/sources.ts"
import type { Vote, VoteIndex } from "../votes/votes.ts"

export type Figure = {
  readonly deputies: Deputies
  readonly values: (feature: ColorableFeature) => Promise<FeatureValues>
  readonly readVote: (vote: Vote) => Promise<ReadVote>
  readonly atlas: () => Promise<Atlas>
}

export async function loadFigure(read: ReadText, catalog: Catalog, keepVoteFiles: Memoize = memoize): Promise<Figure> {
  const deputies = deputiesOf("", await loadAssemblyTables(read, Promise.resolve(catalog)))
  const cache = createFeatureCache(createFeatureStore(deputies.initRows, read))
  const votes = createVoteSource(catalog, deputies.people, read, keepVoteFiles)
  const atlas = memoize(() => loadConstituencyMap(read).then(map => ({ map, labels: deputies.constituencyLabels })))
  return { deputies, values: cache.load, readVote: votes.read, atlas: () => atlas(null) }
}

// The legend the site draws beside this view's figure, from the same readings, on the same deputies.
export async function figureLegend(view: View, votes: VoteIndex, figure: Figure): Promise<SideLegend | null> {
  const { scrutin } = shownView(view)
  const listed = scrutin === null ? undefined : votes.byId.get(scrutin)
  const vote = listed === undefined ? null : await figure.readVote(listed)
  const sitting = (vote && sittingOn(figure.deputies, vote.reading.roster)) ?? figure.deputies.sitting
  const drawn = sitting.deputies.map(deputy => deputy.id)
  const color = view.color.of
  const values = new Map(color.kind === "vote" ? [] : [[color.key, await figure.values(color)]])
  const places = view.layout.form === "map" ? placesOf(holdersOn(vote?.reading.roster ?? null, figure.deputies.byConstituency), drawn, await figure.atlas()) : null
  const colored = colorWith(view.color, source => valueReadingOf(source, { drawn, values, vote }))
  return (
    colored &&
    sideLegendOf({
      legend: colored.paint.legend,
      vote: legendVoteOf(colored.reading.source, vote),
      hollow: NO_HOLLOW,
      vacancies: vacanciesOf(view.layout.form, { emptySeats: sitting.emptySeats, places }),
    })
  )
}
