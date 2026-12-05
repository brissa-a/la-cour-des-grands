import assert from "node:assert/strict"
import { test } from "node:test"
import { deputyId } from "../data/deputyId.ts"
import { parseViewBox } from "../data/viewBox.ts"
import type { Frame } from "../forms/form.ts"
import { arrange, layOut } from "../forms/registry.ts"
import { drawnVacancies, type SideLegend } from "../layout/sideLegend.ts"
import { holdersOn, placesOf } from "../sources/places.ts"
import { readingOf } from "../sources/read.ts"
import { seatsOf } from "../sources/seats.ts"
import { PLACE, SEAT } from "../sources/shapes.ts"
import { loadShareData } from "./data.ts"
import { figureLegend } from "./figure.ts"
import { FILES, readerOf } from "./fixture.test.ts"
import { parseShared } from "./query.ts"
import { legendEntries } from "./texts.ts"

const DATA = await loadShareData(readerOf(FILES))
const FIGURE = await DATA.figure()
const KNOWN = { ...DATA, positions: [SEAT, PLACE] }
const FRAME: Frame = { area: { left: 0, top: 0, right: 2, bottom: 1.2 }, bleed: 0, px: 0.001, screen: "desktop" }

function viewOf(search: string) {
  const params = new URLSearchParams(search)
  return parseShared(name => params.get(name), KNOWN).view
}

async function legendOf(search: string): Promise<SideLegend> {
  return (await figureLegend(viewOf(search), DATA.votes, FIGURE)) ?? assert.fail(`no legend for ${search}`)
}

async function said(search: string): Promise<readonly string[]> {
  return legendEntries(await legendOf(search)).map(entry => entry.text)
}

test("a vote colouring the figure is told by the counts of every deputy holding a seat that day, those the hemicycle cannot draw included", async () => {
  assert.deepEqual(await said("vote=VTANR5L17V242"), ["2 pour", "1 contre", "1 abstention", "1 non-votant"])
  const legend = await legendOf("vote=VTANR5L17V242")
  assert.ok(legend.kind === "vote")
  assert.deepEqual(legend.cast[0]?.members, [deputyId("PA720614")])
  assert.deepEqual(await said("vote=VTANR5L17V1"), ["2 pour", "3 absents ou contre"])
})

test("a feature colouring a vote's figure counts the deputies drawn on the vote's day, not today's", async () => {
  assert.deepEqual(await said("vote=VTANR5L17V242&color=deputies/init.csv:group&chart=vote"), ["1 LFI-NFP", "1 DR", "1 RN"])
  assert.deepEqual(await said("color=deputies/init.csv:group&chart=deputies/init.csv:group"), ["1 LFI-NFP", "1 LIOT", "1 RN"])
})

test("a vote the figure does not show leaves its legend as it is without the vote", async () => {
  assert.deepEqual(await legendOf("vote=VTANR5L17V242&color=deputies/init.csv:group"), await legendOf(""))
  assert.deepEqual(await said(""), ["1 LFI-NFP", "1 LIOT", "1 RN", "1 siège sans député"])
})

test("a number colouring the figure is told by its scale over the deputies drawn", async () => {
  assert.deepEqual(await said("color=deputies/init.csv:age"), ["32 à 58 ans", "42 ans en moyenne"])
})

test("the empty seats or constituencies counted are those the figure's layout draws", async () => {
  const today = FIGURE.deputies.sitting
  const drawn = today.deputies.map(deputy => deputy.id)
  const group = DATA.features.find(feature => feature.key === "deputies/init.csv:group") ?? assert.fail("no group")
  const values = new Map([[group.key, await FIGURE.values(group)]])
  const seats = seatsOf(today, { box: parseViewBox("-1 -1 2 1.2") ?? assert.fail("box"), markup: "" })
  const places = placesOf(holdersOn(null, FIGURE.deputies.byConstituency), drawn, await FIGURE.atlas())
  const cases: readonly (readonly [string, string | null])[] = [
    ["", "1 siège sans député"],
    ["layout=map", "1 circonscription sans député"],
    ["chart=deputies/init.csv:group", null],
    ["chart=deputies/init.csv:group&layout=halfRings", null],
  ]
  for (const [search, empty] of cases) {
    const view = viewOf(search)
    const legend = await legendOf(search)
    assert.ok(legend.kind === "values", search)
    assert.equal(legend.emptySeats && `${legend.emptySeats.count} ${legend.emptySeats.label}`, empty, search)
    const arranged = arrange(view.layout, source => readingOf(source, { drawn, values, vote: null, seats, places }), () => 0) ?? assert.fail(search)
    assert.equal(legend.emptySeats?.count ?? 0, drawnVacancies(layOut(arranged, FRAME).marks).count, search)
  }
})

test("a view not on the map never reads the map, so a version without one still tells its figure", async () => {
  const withoutMap = Object.fromEntries(Object.entries(FILES).filter(([path]) => path !== "constituencies/map.geojson"))
  const data = await loadShareData(readerOf(withoutMap))
  const legend = await figureLegend(viewOf("chart=deputies/init.csv:group&layout=halfRings"), data.votes, await data.figure())
  assert.deepEqual(legend && legendEntries(legend).map(entry => entry.text), ["1 LFI-NFP", "1 LIOT", "1 RN"])
})

test("a vote colouring the map is told by its counts", async () => {
  assert.deepEqual(await said("vote=VTANR5L17V242&layout=map"), ["2 pour", "1 contre", "1 abstention", "1 non-votant"])
})

test("the figure's deputies keep their photos as paths of the data version", () => {
  assert.equal(FIGURE.deputies.people.get(deputyId("PA720614"))?.photo, "photos/PA720614.webp")
})
