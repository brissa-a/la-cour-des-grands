import assert from "node:assert/strict"
import { test } from "node:test"
import { constituencyCode, type ConstituencyCode } from "../address/codes.ts"
import type { LonLat, Shape } from "../address/geometry.ts"
import type { Atlas, MapPlace } from "../data/constituencyMap.ts"
import type { ConstituencyLabel } from "../data/person.ts"
import type { Rect } from "../preview/placement.ts"
import type { Point } from "../sources/shapes.ts"
import { boundsOf, constituencyOrder, departmentBorders, insetProjection, lambert, mapLayout, plate, ringPath, shapePath } from "./mapLayout.ts"

function code(value: string): ConstituencyCode {
  return constituencyCode(value) ?? assert.fail(`invalid constituency fixture "${value}"`)
}

const square = (lon: number, lat: number, size = 0.2): LonLat[] => [[lon, lat], [lon + size, lat], [lon + size, lat + size], [lon, lat + size], [lon, lat]]
const placed = (lon: number, lat: number, size = 0.2): MapPlace => ({ point: [lon + size / 2, lat + size / 2], shape: [{ outer: square(lon, lat, size), holes: [] }] })
const label = (department: string, department_number: string): ConstituencyLabel => ({ department, department_number, constituency_number: "1" })

const MAP: ReadonlyMap<ConstituencyCode, MapPlace> = new Map([
  [code("01-1"), placed(5, 46)],
  [code("01-2"), placed(5.25, 46)],
  [code("69-1"), placed(4.5, 45.5)],
  [code("29-1"), placed(-4.3, 48.3)],
  [code("2A-1"), placed(8.8, 41.8)],
  [code("75-1"), { point: [2.325, 48.875], shape: [{ outer: [[2.3, 48.85], [2.35, 48.85], [2.35, 48.9], [2.3, 48.9], [2.3, 48.85]], holes: [] }] }],
  [code("92-1"), { point: [2.275, 48.875], shape: [{ outer: [[2.25, 48.85], [2.3, 48.85], [2.3, 48.9], [2.25, 48.9], [2.25, 48.85]], holes: [] }] }],
  [code("93-1"), placed(2.4, 48.9, 0.05)],
  [code("94-1"), placed(2.4, 48.8, 0.05)],
  [code("77-1"), placed(2.5, 48.85, 0.05)],
  [code("971-1"), placed(-61.6, 16.1)],
  [code("971-2"), placed(-51.6, 6)],
  [code("972-1"), placed(-61, 14.6)],
  [code("973-1"), placed(-53, 4)],
  [code("974-1"), placed(55.4, -21.2)],
  [code("976-1"), placed(45.1, -12.8)],
])

const NAMES: Readonly<Record<string, string>> = {
  "01": "Ain", "69": "Rhône", "29": "Finistère", "2A": "Corse-du-Sud", "75": "Paris", "92": "Hauts-de-Seine", "93": "Seine-Saint-Denis",
  "94": "Val-de-Marne", "77": "Seine-et-Marne", "971": "Guadeloupe", "972": "Martinique", "973": "Guyane", "974": "Réunion", "976": "Mayotte",
  "099": "Français établis hors de France", "975": "Saint-Pierre-et-Miquelon", "987": "Polynésie Française",
}

const LABELS: ReadonlyMap<ConstituencyCode, ConstituencyLabel> = new Map(
  ["987-2", "099-2", ...MAP.keys(), "099-1", "987-1", "975-1"].map(value => {
    const department = value.slice(0, value.indexOf("-"))
    return [code(value), label(NAMES[department] ?? assert.fail(department), department)]
  }),
)

const ATLAS: Atlas = { map: MAP, labels: LABELS }

const MAINLAND_SHAPES = [...MAP].filter(([value]) => !value.startsWith("97")).map(([, { shape }]) => shape)

const inside = ({ x, y }: Point, { left, top, right, bottom }: Rect) => x > left && x < right && y > top && y < bottom

const tenth = ({ x, y }: Point): Point => ({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 })

function pointOf(layout: { readonly pointOf: ReadonlyMap<ConstituencyCode, Point> }, value: string): Point {
  return layout.pointOf.get(code(value)) ?? assert.fail(`no point for ${value}`)
}

function placeOf(value: string): MapPlace {
  return MAP.get(code(value)) ?? assert.fail(value)
}

test("the mainland is drawn by the conic projection centred on 46.5° N, 3° E, north up and east to the right", () => {
  const project = lambert()
  const centre = project([3, 46.5])
  assert.ok(Math.abs(centre.x) < 1e-12 && Math.abs(centre.y) < 1e-12, JSON.stringify(centre))
  assert.ok(project([3, 48]).y < 0 && Math.abs(project([3, 48]).x) < 1e-12)
  assert.ok(project([5, 46.5]).x > 0 && project([1, 46.5]).x < 0)
  const north = project([3, 47.5])
  const south = project([3, 45.5])
  assert.ok(Math.abs(north.y + south.y) < 0.002 && Math.abs(north.y + 0.01745) < 0.0001, `${north.y} ${south.y}`)
  const bend = project([8, 46.5])
  assert.ok(Math.abs(bend.x - 0.05997) < 0.00001 && Math.abs(bend.y + 0.0019) < 0.00001, JSON.stringify(bend))
})

test("an island far from the mainland is drawn flat, its longitudes shrunk by the cosine of its latitude", () => {
  assert.deepEqual(plate(60)([10, 20]), { x: 10 * Math.cos(Math.PI / 3), y: -20 })
})

test("an inset fits the outer rings in its box, centred under its title, and is as tall as its drawing when given no height", () => {
  const shapes: Shape[] = [[{ outer: [[1, 2], [5, 2], [5, 4], [1, 2]], holes: [[[50, 50], [60, 60], [50, 60], [50, 50]]] }]]
  const flat = ([x, y]: LonLat) => ({ x, y })
  const wide = insetProjection(flat, shapes, { left: 100, top: 10, width: 50 }, 40, 5, 10)
  assert.deepEqual(wide.frame, { left: 100, top: 10, right: 150, bottom: 50 })
  assert.deepEqual([wide.to([1, 2]), wide.to([5, 4])], [{ x: 105, y: 22.5 }, { x: 145, y: 42.5 }])
  const tall = insetProjection(flat, shapes, { left: 100, top: 10, width: 50 }, 100, 5, 10)
  assert.deepEqual([tall.to([1, 2]), tall.to([5, 4])], [{ x: 105, y: 52.5 }, { x: 145, y: 72.5 }])
  const narrow = insetProjection(flat, shapes, { left: 0, top: 0, width: 50 }, 25, 5, 10)
  assert.deepEqual([narrow.to([1, 2]), narrow.to([5, 4])], [{ x: 15, y: 10 }, { x: 35, y: 20 }])
  const free = insetProjection(flat, shapes, { left: 0, top: 20, width: 50 }, null, 5, 10)
  assert.deepEqual(free.frame, { left: 0, top: 20, right: 50, bottom: 20 + 20 + 15 })
  assert.deepEqual([free.to([1, 2]), free.to([5, 4])], [{ x: 5, y: 30 }, { x: 45, y: 50 }])
})

test("the bounds of points run from their least to their greatest coordinates", () => {
  assert.deepEqual(boundsOf([{ x: 3, y: -1 }, { x: -2, y: 5 }, { x: 0, y: 0 }]), { left: -2, top: -1, right: 3, bottom: 5 })
})

test("constituencies go by department, Corsica's between the 19th and the 21st and the French abroad last, then by number", () => {
  const codes = ["099-1", "21-1", "2B-1", "75-10", "971-1", "2A-1", "19-1", "75-2", "01-3"].map(code)
  assert.deepEqual(codes.sort(constituencyOrder), ["01-3", "19-1", "2A-1", "2B-1", "21-1", "75-2", "75-10", "971-1", "099-1"])
})

test("the map is 1616 wide: the mainland 1000 wide, then a 600 wide column of insets 16 beside it, the overseas departments three to a row", () => {
  const layout = mapLayout(ATLAS)
  assert.equal(layout.width, 1616)
  assert.equal(layout.radius, 6.5)
  assert.equal(layout.rowGap, 30)
  assert.deepEqual(layout.frames, [
    { left: 1016, top: 0, right: 1616, bottom: 360 },
    { left: 1016, top: 376, right: 1206, bottom: 566 },
    { left: 1221, top: 376, right: 1411, bottom: 566 },
    { left: 1426, top: 376, right: 1616, bottom: 566 },
    { left: 1016, top: 578, right: 1206, bottom: 768 },
    { left: 1221, top: 578, right: 1411, bottom: 768 },
    { left: 1426, top: 578, right: 1616, bottom: 768 },
    { left: 1016, top: 784, right: 1616, bottom: 784 + 40 + 2 * 30 + 10 },
  ])
  assert.equal(layout.height, Math.max(784 + 110, insetProjection(lambert(), MAINLAND_SHAPES, { left: 0, top: 0, width: 1000 }, null, 24, 24).frame.bottom))
  assert.deepEqual(layout.order.slice(0, 5), ["01-1", "01-2", "2A-1", "29-1", "69-1"])
  assert.deepEqual(layout.order.slice(-5), ["976-1", "987-1", "987-2", "099-1", "099-2"])
})

test("every constituency has a place: the mainland's on the mainland, Paris and its inner suburbs in their inset, each overseas department in its own", () => {
  const layout = mapLayout(ATLAS)
  assert.deepEqual([...layout.pointOf.keys()].sort(), [...LABELS.keys()].sort())
  const [paris, guadeloupe, martinique, guyane, reunion, mayotte] = layout.frames
  const mainland: Rect = { left: 0, top: 0, right: 1000, bottom: layout.height }
  for (const value of ["01-1", "01-2", "69-1", "29-1", "2A-1", "77-1"]) assert.ok(inside(pointOf(layout, value), mainland), value)
  for (const value of ["75-1", "92-1", "93-1", "94-1"]) assert.ok(paris && inside(pointOf(layout, value), paris), value)
  for (const [value, cell] of [["971-1", guadeloupe], ["971-2", guadeloupe], ["972-1", martinique], ["973-1", guyane], ["974-1", reunion], ["976-1", mayotte]] as const)
    assert.ok(cell && inside(pointOf(layout, value), cell), value)
  assert.ok(pointOf(layout, "29-1").x < pointOf(layout, "01-1").x && pointOf(layout, "2A-1").y > pointOf(layout, "29-1").y)
})

test("a constituency is placed where its inset projects its point, Paris's by the conic projection, an overseas one flat at the middle latitude of its department", () => {
  const layout = mapLayout(ATLAS)
  const shapesOf = (values: readonly string[]) => values.map(value => placeOf(value).shape)
  const paris = insetProjection(lambert(), shapesOf(["75-1", "92-1", "93-1", "94-1"]), { left: 1016, top: 0, width: 600 }, 360, 15.6, 36)
  assert.deepEqual(pointOf(layout, "93-1"), tenth(paris.to(placeOf("93-1").point)))
  const guadeloupe = insetProjection(plate((16.2 + 6.1) / 2), shapesOf(["971-1", "971-2"]), { left: 1016, top: 376, width: 190 }, 190, 16, 44)
  assert.deepEqual(pointOf(layout, "971-2"), tenth(guadeloupe.to(placeOf("971-2").point)))
  assert.deepEqual(pointOf(layout, "971-1"), tenth(guadeloupe.to(placeOf("971-1").point)))
  const mainland = insetProjection(lambert(), MAINLAND_SHAPES, { left: 0, top: 0, width: 1000 }, null, 24, 24)
  assert.deepEqual(pointOf(layout, "29-1"), tenth(mainland.to(placeOf("29-1").point)))
})

test("on the mainland, the outer suburbs are not pushed by Paris and its inner suburbs, whose dots are in their own inset", () => {
  const mainland = insetProjection(lambert(), MAINLAND_SHAPES, { left: 0, top: 0, width: 1000 }, null, 24, 24)
  const home = mainland.to(placeOf("77-1").point)
  const near = mainland.to(placeOf("94-1").point)
  assert.ok(Math.hypot(home.x - near.x, home.y - near.y) < 2 * 6.5, "the fixture puts 77-1 within a dot of 94-1")
  assert.deepEqual(pointOf(mapLayout(ATLAS), "77-1"), tenth(home))
})

test("the mainland marks where the Paris inset is taken from, 4 wider than Paris and its inner suburbs on each side", () => {
  const { zoomed } = mapLayout(ATLAS)
  const mainland = insetProjection(lambert(), MAINLAND_SHAPES, { left: 0, top: 0, width: 1000 }, null, 24, 24)
  const paris = boundsOf(["75-1", "92-1", "93-1", "94-1"].flatMap(value => placeOf(value).shape.flatMap(polygon => polygon.outer.map(mainland.to))))
  assert.deepEqual(zoomed, { left: paris.left - 4, top: paris.top - 4, right: paris.right + 4, bottom: paris.bottom + 4 })
  assert.equal(mapLayout({ map: new Map([...MAP].filter(([value]) => !/^(75|92|93|94)-/.test(value))), labels: LABELS }).zoomed, null)
})

test("the French abroad sit four to a row in the cell after the overseas departments, the other territories one department to a row in a list", () => {
  const layout = mapLayout(ATLAS)
  assert.deepEqual(pointOf(layout, "099-1"), { x: 1426 + 24 + 6.5, y: 578 + 40 + 6.5 + 6 })
  assert.deepEqual(pointOf(layout, "099-2"), { x: 1426 + 24 + 6.5 + 40, y: 578 + 40 + 6.5 + 6 })
  const row = (index: number) => 784 + 40 + 15 + index * 30
  assert.deepEqual(pointOf(layout, "975-1"), { x: 1016 + 24 + 6.5, y: row(0) })
  assert.deepEqual(pointOf(layout, "987-1"), { x: 1016 + 24 + 6.5, y: row(1) })
  assert.deepEqual(pointOf(layout, "987-2"), { x: 1016 + 24 + 6.5 + 23, y: row(1) })
  const many = new Map([...LABELS, ...["099-3", "099-4", "099-5"].map((value): [ConstituencyCode, ConstituencyLabel] => [code(value), label("Français établis hors de France", "099")])])
  assert.deepEqual(pointOf(mapLayout({ map: MAP, labels: many }), "099-5"), { x: 1426 + 24 + 6.5, y: 578 + 40 + 6.5 + 6 + 40 })
})

test("each inset is titled at its top left, the overseas ones by their department, and each listed department named after its dots", () => {
  const item = (y: number, text: string) => ({ at: { x: 1016 + 24 + 3 * 23 + 6, y }, text, kind: "item" })
  assert.deepEqual(mapLayout(ATLAS).texts, [
    { at: { x: 1028, y: 10 }, text: "Paris et petite couronne", kind: "title" },
    { at: { x: 1028, y: 386 }, text: "Guadeloupe", kind: "title" },
    { at: { x: 1233, y: 386 }, text: "Martinique", kind: "title" },
    { at: { x: 1438, y: 386 }, text: "Guyane", kind: "title" },
    { at: { x: 1028, y: 588 }, text: "Réunion", kind: "title" },
    { at: { x: 1233, y: 588 }, text: "Mayotte", kind: "title" },
    { at: { x: 1438, y: 588 }, text: "À l'étranger", kind: "title" },
    { at: { x: 1028, y: 794 }, text: "Autres territoires d'outre-mer", kind: "title" },
    item(839, "Saint-Pierre-et-Miquelon"),
    item(869, "Polynésie Française"),
  ])
})

test("the listed names leave room for the most dots a listed department has", () => {
  const five = new Map([...LABELS, ...["987-3", "987-4", "987-5"].map((value): [ConstituencyCode, ConstituencyLabel] => [code(value), label("Polynésie Française", "987")])])
  const names = mapLayout({ map: MAP, labels: five }).texts.filter(text => text.kind === "item")
  assert.deepEqual(names.map(text => text.at.x), [1016 + 24 + 5 * 23 + 6, 1016 + 24 + 5 * 23 + 6])
})

test("without territories to list, the map ends under the cell of the French abroad or under the mainland, whichever is lower", () => {
  const labels = new Map([...LABELS].filter(([value]) => MAP.has(value) || value.startsWith("099")))
  const layout = mapLayout({ map: MAP, labels })
  assert.equal(layout.frames.length, 7)
  assert.equal(layout.texts.filter(text => text.kind !== "title").length, 0)
  const mainland = insetProjection(lambert(), MAINLAND_SHAPES, { left: 0, top: 0, width: 1000 }, null, 24, 24).frame.bottom
  assert.equal(layout.height, Math.max(768, mainland))
  const flat = new Map([[code("01-1"), { point: [5, 46], shape: [{ outer: [[4, 46], [6, 46], [6, 46.01], [4, 46]], holes: [] }] }] as const])
  assert.equal(mapLayout({ map: flat, labels: new Map([...labels].filter(([value]) => flat.has(value) || value.startsWith("099"))) }).height, 376 + 190)
})

test("constituencies drawn on the same spot are spread at least two radii and a gap apart", () => {
  const crowded = new Map([...MAP, [code("01-1"), placed(5.25, 46)]])
  const layout = mapLayout({ map: crowded, labels: LABELS })
  const [a, b] = [pointOf(layout, "01-1"), pointOf(layout, "01-2")]
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= (2 * 6.5 + 1.2) * 0.99, `${Math.hypot(a.x - b.x, a.y - b.y)}`)
})

test("the land is drawn ring by ring, each rounded to a tenth, without repeated points or rings too small to enclose anything", () => {
  const flat = ([x, y]: LonLat) => ({ x, y })
  assert.equal(ringPath([[0, 0], [1.04, 0], [1.01, 0.02], [1, 1], [0, 1], [0, 0]], flat), "M0 0 1 0 1 1 0 1Z")
  assert.equal(ringPath([[0, 0], [1, 0], [1, 0.01], [0, 0]], flat), "")
  assert.equal(ringPath([[0, 0], [1, 0], [1, 1]], flat), "M0 0 1 0 1 1Z")
  assert.equal(ringPath([[0, 0], [1, 0], [1, 1], [1.01, 1.02], [0, 1], [0, 0]], flat), "M0 0 1 0 1 1 0 1Z")
  const shape: Shape = [{ outer: [[0, 0], [2, 0], [2, 2], [0, 0]], holes: [[[1, 0.5], [1.5, 0.5], [1.5, 1], [1, 0.5]]] }, { outer: [[5, 5], [6, 5], [6, 6], [5, 5]], holes: [] }]
  assert.equal(shapePath(shape, flat), "M0 0 2 0 2 2ZM1 0.5 1.5 0.5 1.5 1ZM5 5 6 5 6 6Z")
  const { land } = mapLayout(ATLAS)
  assert.match(land, /^(M[\d. -]+Z)+$/)
  assert.equal(land.match(/M/g)?.length, MAP.size + 4)
})

test("a border is drawn once where two departments meet, along the edges they share, not between constituencies of one department nor at a lone shared vertex", () => {
  const flat = ([x, y]: LonLat) => ({ x, y })
  const one = (value: string, outer: LonLat[], holes: LonLat[][] = []) => ({ code: code(value), shape: [{ outer, holes }] })
  const ain = one("01-1", [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]])
  const gex = one("01-2", [[1, 0], [2, 0], [2, 1], [1, 1], [1, 0]])
  const rhone = one("69-1", [[2, 1], [2, 0], [3, 0], [3, 2], [2, 2], [2, 1]])
  const isere = one("38-1", [[9, 9], [10, 9], [10, 10], [9, 9]], [[[2, 2], [3, 2], [3, 3], [2, 2]]])
  assert.equal(departmentBorders([ain, gex, rhone, isere], flat), "M2 0 2 1M3 2 2 2")
  assert.equal(departmentBorders([ain, gex], flat), "")
  assert.equal(departmentBorders([rhone, gex], flat), "M2 1 2 0")
  assert.equal(departmentBorders([isere, rhone, gex], flat), "M2 2 3 2M2 1 2 0")
  const west = one("01-1", [[0, 0], [1, 0], [1, 1], [1, 2], [0, 2], [0, 0]])
  const east = one("69-1", [[1, 0], [2, 0], [2, 2], [1, 2], [1, 1], [1, 0]])
  assert.equal(departmentBorders([west, east], flat), "M1 0 1 1 1 2")
  const { borders } = mapLayout(ATLAS)
  assert.match(borders, /^(M[\d. -]+)+$/)
  assert.equal(borders.match(/M/g)?.length, 2)
  const far = one("69-1", [[1, 21], [5, 5], [6, 6], [1, 21]])
  const near = one("01-1", [[12, 1], [5, 5], [8, 8], [12, 1]])
  assert.equal(departmentBorders([far, near], flat), "")
  const corner = (value: string, sign: number) => one(value, [[0, 0], [sign, 0], [sign, sign], [0, 0]])
  assert.equal(departmentBorders([corner("01-1", 1), corner("69-1", -1)], flat), "")
})
