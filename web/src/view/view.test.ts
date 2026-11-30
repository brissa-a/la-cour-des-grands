import assert from "node:assert/strict"
import { test } from "node:test"
import type { CategoryFeature, NumberFeature } from "../data/features.ts"
import { PLACE, SEAT, VOTE } from "../sources/shapes.ts"
import { voteId } from "../votes/voteId.ts"
import { choiceKey, panelRows, pressed } from "../panel/rows.ts"
import { withParams } from "../url.ts"
import { defaultColoring, HEMICYCLE, mainOf, parseView, shownView, viewParams, VOTE_COLOR, withoutScrutin, type View } from "./view.ts"

const GROUP: CategoryFeature = { kind: "category", key: "deputies/init.csv:group", file: "deputies/init.csv", column: "group", title: "Groupe politique", values: "g" }
const CIVILITY: CategoryFeature = { kind: "category", key: "deputies/init.csv:civility", file: "deputies/init.csv", column: "civility", title: "Civilité", values: "c" }
const AGE: NumberFeature = { kind: "number", key: "deputies/init.csv:age", file: "deputies/init.csv", column: "age", title: "Âge" }
const REGION: CategoryFeature = { kind: "category", key: "deputies/init.csv:region", file: "deputies/init.csv", column: "region", title: "Région", values: "r" }
const FEATURES = [CIVILITY, AGE, GROUP, REGION]
const SCRUTIN = voteId("VTANR5L17V8427")
assert.ok(SCRUTIN)

export const impossible: readonly View[] = [
  // @ts-expect-error a vote in colour without a scrutin
  { scrutin: null, color: VOTE_COLOR, layout: HEMICYCLE },
  // @ts-expect-error a vote in columns without a scrutin
  { scrutin: null, color: { paint: "palette", of: GROUP }, layout: { form: "columns", picks: { main: VOTE } } },
  // @ts-expect-error a gradient on a category
  { scrutin: null, color: { paint: "gradient", of: GROUP }, layout: HEMICYCLE },
  // @ts-expect-error a palette on a number
  { scrutin: null, color: { paint: "palette", of: AGE }, layout: HEMICYCLE },
  // @ts-expect-error the seat in colour
  { scrutin: null, color: { paint: "palette", of: SEAT }, layout: HEMICYCLE },
  // @ts-expect-error the hemicycle laid out by a feature
  { scrutin: null, color: { paint: "palette", of: GROUP }, layout: { form: "hemicycle", picks: { main: AGE } } },
  // @ts-expect-error columns of seats
  { scrutin: null, color: { paint: "palette", of: GROUP }, layout: { form: "columns", picks: { main: SEAT } } },
  // @ts-expect-error half-rings of seats, which make no parts to split the arc into
  { scrutin: null, color: { paint: "palette", of: GROUP }, layout: { form: "halfRings", picks: { main: SEAT } } },
  // @ts-expect-error the constituencies in colour
  { scrutin: null, color: { paint: "palette", of: PLACE }, layout: HEMICYCLE },
  // @ts-expect-error the hemicycle laid out by constituency
  { scrutin: null, color: { paint: "palette", of: GROUP }, layout: { form: "hemicycle", picks: { main: PLACE } } },
  // @ts-expect-error the map laid out by seat
  { scrutin: null, color: { paint: "palette", of: GROUP }, layout: { form: "map", picks: { main: SEAT } } },
  // @ts-expect-error the map laid out by a feature
  { scrutin: null, color: { paint: "palette", of: GROUP }, layout: { form: "map", picks: { main: GROUP } } },
  // @ts-expect-error columns of constituencies
  { scrutin: null, color: { paint: "palette", of: GROUP }, layout: { form: "columns", picks: { main: PLACE } } },
]

const BY_GROUP = defaultColoring(FEATURES, GROUP.key) ?? assert.fail("the group colouring")

function parse(search: string) {
  const params = new URLSearchParams(search)
  return parseView(name => params.get(name), FEATURES, BY_GROUP, [SEAT, PLACE])
}

function written(view: View, search = ""): string {
  return withParams(viewParams(view, GROUP.key), search, "").replace(/^\?/, "")
}

test("a link reads its colour and layout features, falls back to the default colour and the hemicycle, and ignores unknown ones", () => {
  assert.deepEqual(parse("").view, { scrutin: null, color: { paint: "palette", of: GROUP }, layout: HEMICYCLE })
  assert.deepEqual(parse("?color=deputies/init.csv:age&chart=deputies/init.csv:civility").view, {
    scrutin: null,
    color: { paint: "gradient", of: AGE },
    layout: { form: "columns", picks: { main: CIVILITY } },
  })
  assert.deepEqual(parse("?color=bogus&chart=bogus&layout=bogus").view, parse("").view)
  assert.deepEqual(parse("?color=vote&chart=vote").view, parse("").view)
  assert.deepEqual(parse("?chart=deputies/init.csv:region&layout=halfRings").view, parse("?chart=deputies/init.csv:region").view)
})

test("a feature drawn in half-rings keeps its link, and the regions, refused there, fall back to their columns", () => {
  for (const feature of [CIVILITY, AGE, GROUP]) {
    const link = `chart=${encodeURIComponent(feature.key)}&layout=halfRings`
    const { view } = parse(`?${link}`)
    assert.deepEqual(view.layout, { form: "halfRings", picks: { main: feature } }, feature.key)
    assert.equal(written(view), link)
  }
  assert.deepEqual(parse("?chart=deputies/init.csv:region&layout=halfRings").view.layout, { form: "columns", picks: { main: REGION } })
  assert.equal(written(parse("?chart=deputies/init.csv:region&layout=halfRings").view), "chart=deputies%2Finit.csv%3Aregion")
})

test("a scrutin in a link colours by the vote unless the link names a colour of its own, and an explicit vote colour wins", () => {
  const vote = (search: string) => parse(`?vote=VTANR5L17V8427&${search}`).view
  assert.deepEqual(vote(""), { scrutin: SCRUTIN, color: VOTE_COLOR, layout: HEMICYCLE })
  assert.deepEqual(vote("chart=vote"), { scrutin: SCRUTIN, color: { paint: "palette", of: GROUP }, layout: { form: "columns", picks: { main: VOTE } } })
  assert.deepEqual(vote("chart=vote&color=deputies/init.csv:age"), { scrutin: SCRUTIN, color: { paint: "gradient", of: AGE }, layout: { form: "columns", picks: { main: VOTE } } })
  assert.deepEqual(vote("chart=vote&color=vote"), { scrutin: SCRUTIN, color: VOTE_COLOR, layout: { form: "columns", picks: { main: VOTE } } })
  assert.deepEqual(vote("chart=deputies/init.csv:age"), { scrutin: SCRUTIN, color: VOTE_COLOR, layout: { form: "columns", picks: { main: AGE } } })
  assert.deepEqual(vote("color=bogus"), vote(""))
  assert.deepEqual(parse("?vote=VTANR5L17V8427&color=deputies/init.csv:age").fallback, { paint: "gradient", of: AGE })
  assert.deepEqual(parse("?vote=nope").view, parse("").view)
})

test("a scrutin in a link that names a colour of its own and no vote layout is kept out of the drawing, and written back with that colour even when it is the default", () => {
  const kept = parse("?vote=VTANR5L17V8427&color=deputies/init.csv:group").view
  assert.deepEqual(kept, { scrutin: SCRUTIN, color: { paint: "palette", of: GROUP }, layout: HEMICYCLE })
  assert.equal(written(kept), "vote=VTANR5L17V8427&color=deputies%2Finit.csv%3Agroup")
  const columns = { scrutin: SCRUTIN, color: { paint: "gradient", of: AGE }, layout: { form: "columns", picks: { main: CIVILITY } } } as const
  assert.equal(written(columns), "vote=VTANR5L17V8427&color=deputies%2Finit.csv%3Aage&chart=deputies%2Finit.csv%3Acivility")
  assert.deepEqual(parse(`?${written(columns)}`).view, columns)
  assert.equal(written({ scrutin: SCRUTIN, color: { paint: "palette", of: GROUP }, layout: { form: "halfRings", picks: { main: VOTE } } }), "vote=VTANR5L17V8427&chart=vote&layout=halfRings")
})

test("a vote in a link that is not a scrutin id is dropped from the view and reported, unlike an empty or absent one", () => {
  for (const search of ["?vote=nope", "?vote=vtanr5l17v8427", "?vote=VTANR5L17V8427%20"]) assert.deepEqual([parse(search).view, parse(search).voteDropped], [parse("").view, true], search)
  assert.deepEqual([parse("").voteDropped, parse("?vote=").voteDropped, parse("?vote=VTANR5L17V8427").voteDropped], [false, false, false])
})

test("a view is written with the scrutin first, the default colour and the default form left out, and old links keep their parameter order", () => {
  assert.equal(written(parse("").view), "")
  assert.equal(written({ scrutin: SCRUTIN, color: VOTE_COLOR, layout: { form: "columns", picks: { main: AGE } } }), "vote=VTANR5L17V8427&color=vote&chart=deputies%2Finit.csv%3Aage")
  const old = "?chart=deputies%2Finit.csv%3Aage&color=deputies%2Finit.csv%3Aregion&deputy=PA1"
  assert.equal(written({ scrutin: null, color: { paint: "palette", of: CIVILITY }, layout: HEMICYCLE }, old), "color=deputies%2Finit.csv%3Acivility&deputy=PA1")
})

const OFFERS = panelRows({ features: FEATURES, order: [GROUP.key], reading: () => null, chosen: { number: 8427 }, votes: null, screen: "desktop", positions: [SEAT, PLACE] })
const COLOR_OFFERS = OFFERS.flatMap(row => row.color)
const LAYOUT_OFFERS = OFFERS.flatMap(row => row.layout)

test("every view the panel's glyphs give survives a round trip through the link", () => {
  for (const color of COLOR_OFFERS)
    for (const layout of LAYOUT_OFFERS) {
      for (const view of [{ scrutin: SCRUTIN, color: color.choice, layout: layout.choice }, withoutScrutin({ scrutin: SCRUTIN, color: color.choice, layout: layout.choice }, BY_GROUP)])
        assert.deepEqual(parse(`?${written(view)}`).view, view, `${String(view.scrutin)} ${choiceKey(color.choice)} × ${choiceKey(layout.choice)}`)
    }
})

test("the map is linked as its layout alone, named by no chart, read back as each deputy in their constituency", () => {
  const map = { form: "map", picks: { main: PLACE } } as const
  for (const [link, color] of [["layout=map", { paint: "palette", of: GROUP }], ["color=deputies%2Finit.csv%3Aage&layout=map", { paint: "gradient", of: AGE }]] as const) {
    const { view } = parse(`?${link}`)
    assert.deepEqual(view, { scrutin: null, color, layout: map })
    assert.equal(written(view), link)
  }
  assert.deepEqual(parse("?vote=VTANR5L17V8427&layout=map").view, { scrutin: SCRUTIN, color: VOTE_COLOR, layout: map })
  assert.equal(written(parse("?vote=VTANR5L17V8427&layout=map").view), "vote=VTANR5L17V8427&color=vote&layout=map")
  assert.deepEqual(parse("?chart=place&layout=map").view.layout, map)
  assert.deepEqual(parse("?chart=place").view.layout, HEMICYCLE)
  assert.deepEqual(parse("?chart=deputies/init.csv:age&layout=map").view.layout, { form: "columns", picks: { main: AGE } })
  assert.equal(written(parse("?layout=hemicycle").view), "")
})

test("a map link on data without the map shows the hemicycle", () => {
  const params = new URLSearchParams("?layout=map&color=deputies/init.csv:age")
  assert.deepEqual(parseView(name => params.get(name), FEATURES, BY_GROUP, [SEAT]).view, { scrutin: null, color: { paint: "gradient", of: AGE }, layout: HEMICYCLE })
})

test("a vote drawn in half-rings keeps its link: the form is read back from it and the same link is written", () => {
  const link = "vote=VTANR5L17V8427&chart=vote&layout=halfRings"
  const { view } = parse(`?${link}`)
  assert.deepEqual(view, { scrutin: SCRUTIN, color: { paint: "palette", of: GROUP }, layout: { form: "halfRings", picks: { main: VOTE } } })
  assert.equal(written(view), link)
})

test("the view drawn leaves out a scrutin that no channel shows, and keeps one that the colour or the layout shows", () => {
  const age = { paint: "gradient", of: AGE } as const
  const columns = { form: "columns", picks: { main: CIVILITY } } as const
  assert.deepEqual(shownView({ scrutin: SCRUTIN, color: age, layout: columns }), { scrutin: null, color: age, layout: columns })
  for (const view of [
    { scrutin: SCRUTIN, color: VOTE_COLOR, layout: columns },
    { scrutin: SCRUTIN, color: age, layout: { form: "halfRings", picks: { main: VOTE } } },
    { scrutin: null, color: age, layout: columns },
  ] as const)
    assert.deepEqual(shownView(view), view)
})

test("leaving the scrutin out keeps the channels that do not read it and puts back the fallback colour and the hemicycle", () => {
  const age = { paint: "gradient", of: AGE } as const
  const columns = { form: "columns", picks: { main: CIVILITY } } as const
  assert.deepEqual(withoutScrutin({ scrutin: SCRUTIN, color: VOTE_COLOR, layout: columns }, age), { scrutin: null, color: age, layout: columns })
  assert.deepEqual(withoutScrutin({ scrutin: SCRUTIN, color: age, layout: { form: "halfRings", picks: { main: VOTE } } }, { paint: "palette", of: GROUP }), { scrutin: null, color: age, layout: HEMICYCLE })
})

test("each glyph of the panel stands for its own choice, and the view it gives presses that glyph again and no other", () => {
  const keys = [...COLOR_OFFERS, ...LAYOUT_OFFERS].map(offer => choiceKey(offer.choice))
  assert.equal(new Set(keys).size, keys.length)
  for (const color of COLOR_OFFERS)
    for (const layout of LAYOUT_OFFERS) {
      const view: View = { scrutin: SCRUTIN, color: color.choice, layout: layout.choice }
      assert.deepEqual(COLOR_OFFERS.filter(offer => pressed(view, offer)), [color])
      assert.deepEqual(LAYOUT_OFFERS.filter(offer => pressed(view, offer)), [layout])
    }
})

test("links shared before the registry keep the view they showed", () => {
  const summary = (search: string) => {
    const { view } = parse(search)
    return [view.scrutin, view.color.paint, mainOf(view.color).kind, view.layout.form, mainOf(view.layout).kind]
  }
  assert.deepEqual(summary("?color=deputies%2Finit.csv%3Aage"), [null, "gradient", "number", "hemicycle", "seat"])
  assert.deepEqual(summary("?chart=deputies%2Finit.csv%3Aage"), [null, "palette", "category", "columns", "number"])
  assert.deepEqual(summary("?chart=deputies%2Finit.csv%3Acivility&color=deputies%2Finit.csv%3Aage"), [null, "gradient", "number", "columns", "category"])
  assert.deepEqual(summary("?vote=VTANR5L17V8427"), [SCRUTIN, "palette", "vote", "hemicycle", "seat"])
  assert.deepEqual(summary("?vote=VTANR5L17V8427&color=vote&chart=vote"), [SCRUTIN, "palette", "vote", "columns", "vote"])
  assert.deepEqual(summary("?vote=VTANR5L17V8427&color=deputies%2Finit.csv%3Aage&chart=vote"), [SCRUTIN, "gradient", "number", "columns", "vote"])
})
