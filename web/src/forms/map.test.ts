import assert from "node:assert/strict"
import { test } from "node:test"
import { constituencyCode, type ConstituencyCode } from "../address/codes.ts"
import type { Atlas, MapPlace } from "../data/constituencyMap.ts"
import { deputyId, type DeputyId } from "../data/deputyId.ts"
import type { Places } from "../sources/shapes.ts"
import type { Frame, Mark } from "./form.ts"
import { layoutOf, mapRatio, placeMap } from "./map.ts"
import { mapLayout } from "./mapLayout.ts"

function code(value: string): ConstituencyCode {
  return constituencyCode(value) ?? assert.fail(`invalid constituency fixture "${value}"`)
}

const placed = (lon: number, lat: number): MapPlace => ({ point: [lon + 0.1, lat + 0.1], shape: [{ outer: [[lon, lat], [lon + 0.2, lat], [lon + 0.2, lat + 0.2], [lon, lat]], holes: [] }] })

const CODES = ["01-1", "01-2", "69-1", "29-1", "099-1", "099-2"].map(code)

const ATLAS: Atlas = {
  map: new Map([[code("01-1"), placed(5, 46)], [code("01-2"), placed(5.4, 46.2)], [code("69-1"), placed(4.8, 45.7)], [code("29-1"), placed(-4.3, 48.3)]]),
  labels: new Map(CODES.map(value => [value, { department: value.slice(0, value.indexOf("-")), department_number: "", constituency_number: "" }])),
}

const A = deputyId("a")
const B = deputyId("b")
const C = deputyId("c")
const D = deputyId("d")
const E = deputyId("e")

function places(holders: readonly (readonly [string, DeputyId | null])[]): Places {
  return {
    codeOf: new Map(holders.flatMap(([value, id]): [DeputyId, ConstituencyCode][] => (id === null ? [] : [[id, code(value)]]))),
    held: new Set(holders.map(([value]) => code(value))),
    atlas: ATLAS,
  }
}

const layout = mapLayout(ATLAS)

const frame = (scale: number, extraHeight: number, screen: Frame["screen"] = "desktop", px = 1): Frame => ({
  area: { left: 10, top: 20, right: 10 + layout.width * scale, bottom: 20 + layout.height * scale + extraHeight },
  bleed: 0,
  px,
  screen,
})

function mapMark(marks: readonly Mark[]): Extract<Mark, { kind: "map" }> {
  return marks.find((mark): mark is Extract<Mark, { kind: "map" }> => mark.kind === "map") ?? assert.fail("no map")
}

test("each deputy is drawn at the place of the constituency held, the map scaled to fill its frame and centred in it", () => {
  const scene = placeMap({ main: places([["01-1", A], ["29-1", B], ["099-2", C]]) }, { frame: frame(0.5, 40) })
  const at = (value: string) => {
    const point = layout.pointOf.get(code(value)) ?? assert.fail(value)
    return { x: 10 + 0.5 * point.x, y: 20 + 20 + 0.5 * point.y }
  }
  assert.deepEqual(scene.dots, new Map([[A, at("01-1")], [B, at("29-1")], [C, at("099-2")]]))
  assert.equal(scene.radius, 6.5 * 0.5)
  assert.equal(scene.snap, 1.5 * 6.5 * 0.5)
  assert.deepEqual(mapMark(scene.marks).fit, { scale: 0.5, offset: { x: 10, y: 40 } })
  const wide = placeMap({ main: places([["01-1", A]]) }, { frame: { ...frame(0.5, 0), area: { left: 0, top: 30, right: layout.width, bottom: 30 + layout.height / 2 } } })
  assert.deepEqual(mapMark(wide.marks).fit, { scale: 0.5, offset: { x: layout.width / 4, y: 30 } })
})

test("a constituency nobody held is drawn empty, one held by a deputy drawn nowhere is not drawn at all", () => {
  const scene = placeMap({ main: places([["01-1", A], ["01-2", null], ["69-1", B], ["099-1", C], ["099-2", D]]) }, { frame: frame(1, 0) })
  assert.deepEqual(mapMark(scene.marks).empty, [layout.pointOf.get(code("29-1"))])
  assert.equal(scene.dots.has(E), false)
})

test("a deputy whose constituency the map does not know is left undrawn", () => {
  const scene = placeMap({ main: { ...places([["01-1", A]]), codeOf: new Map([[A, code("01-1")], [B, code("75-1")]]) } }, { frame: frame(1, 0) })
  assert.deepEqual([...scene.dots.keys()], [A])
})

test("the arrows of a card step through the constituencies department by department, in order, over those without a deputy", () => {
  const scene = placeMap({ main: places([["69-1", A], ["01-2", B], ["099-2", C], ["01-1", D], ["099-1", E]]) }, { frame: frame(1, 0) })
  assert.deepEqual(scene.lines, [[D, B], [A], [E, C]])
  assert.equal(scene.card, "above")
  assert.equal(scene.hub, null)
  assert.equal(scene.where(A), null)
  assert.equal(scene.hollow.size, 0)
})

test("the territories' names are 12 px on a computer and 11 on a phone, and never taller than a row of the list", () => {
  const size = (scale: number, screen: Frame["screen"], px: number) => mapMark(placeMap({ main: places([]) }, { frame: frame(scale, 0, screen, px) }).marks).textSize
  assert.equal(size(2, "desktop", 1), 12 / 2)
  assert.equal(size(2, "phone", 1), 11 / 2)
  assert.equal(size(4, "desktop", 3), (12 * 3) / 4)
  assert.equal(size(0.25, "desktop", 1), 30 / 1.15)
})

test("the map's layout is worked out once per atlas, its ratio that of the layout", () => {
  assert.equal(layoutOf(ATLAS), layoutOf(ATLAS))
  assert.notEqual(layoutOf({ ...ATLAS }), layoutOf(ATLAS))
  assert.deepEqual(layoutOf(ATLAS), layout)
  assert.equal(mapRatio(ATLAS), layout.width / layout.height)
})
