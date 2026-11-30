import type { ConstituencyCode } from "../address/codes.ts"
import type { LonLat, Ring, Shape } from "../address/geometry.ts"
import type { Atlas } from "../data/constituencyMap.ts"
import { spreadPoints } from "../layout/spread.ts"
import type { Rect } from "../preview/placement.ts"
import type { Point } from "../sources/shapes.ts"

export type MapText = { readonly at: Point; readonly text: string; readonly kind: "title" | "item" }

// In the layout's own units: `land` and `borders` are SVG paths, `zoomed` the part of the mainland the Paris inset enlarges.
export type MapLayout = {
  readonly width: number
  readonly height: number
  readonly radius: number
  readonly rowGap: number
  readonly pointOf: ReadonlyMap<ConstituencyCode, Point>
  readonly order: readonly ConstituencyCode[]
  readonly frames: readonly Rect[]
  readonly land: string
  readonly borders: string
  readonly zoomed: Rect | null
  readonly texts: readonly MapText[]
}

// From the approved mockup (v16, its wide map): the mainland 1000 wide, a 600 wide column of insets beside it, the room
// each inset keeps around its drawing and under its title, the dots' radius and the gap spreading leaves between them.
const MAINLAND = { width: 1000, margin: 24, title: 24 }
const GAP = 16
const SIDE = 600
const PARIS = { height: 360, margin: 15.6, title: 36 }
const CELL = { size: 190, across: 3, gapX: 15, gapY: 12, margin: 16, title: 44 }
const ABROAD = { across: 4, step: 40, title: 40, below: 6 }
const LIST = { title: 40, row: 30, end: 10, left: 24, dotGap: 10, labelGap: 6, dotsBeforeLabel: 3 }
const TITLE_AT = { x: 12, y: 10 }
const RADIUS = 6.5
const SPREAD_GAP = 1.2
const ZOOMED_PAD = 4
const DECIMALS = 10

const PARIS_AREA: ReadonlySet<string> = new Set(["75", "92", "93", "94"])
const ABROAD_DEPARTMENT = "099"
const OVERSEAS: ReadonlySet<string> = new Set(["971", "972", "973", "974", "976"])

const PARIS_TITLE = "Paris et petite couronne"
const ABROAD_TITLE = "À l'étranger"
const LIST_TITLE = "Autres territoires d'outre-mer"

type Project = (lonLat: LonLat) => Point

type Box = { readonly left: number; readonly top: number; readonly width: number }

type Inset = { readonly places: readonly Drawn[]; readonly to: Project; readonly frame: Rect }

export function departmentOf(code: ConstituencyCode): string {
  return code.slice(0, code.indexOf("-"))
}

export function constituencyOrder(a: ConstituencyCode, b: ConstituencyCode): number {
  return departmentRank(departmentOf(a)) - departmentRank(departmentOf(b)) || numberOf(a) - numberOf(b)
}

function departmentRank(department: string): number {
  if (department === ABROAD_DEPARTMENT) return Infinity
  if (department === "2A") return 20.1
  if (department === "2B") return 20.2
  return Number(department)
}

function numberOf(code: ConstituencyCode): number {
  return Number(code.slice(code.indexOf("-") + 1))
}

// Lambert conformal conic on the parallels 44° and 49°, as France's own maps: north is up and shapes keep their angles.
export function lambert(): Project {
  const p1 = radians(44)
  const p2 = radians(49)
  const p0 = radians(46.5)
  const l0 = radians(3)
  const t = (phi: number) => Math.tan(Math.PI / 4 + phi / 2)
  const n = Math.log(Math.cos(p1) / Math.cos(p2)) / Math.log(t(p2) / t(p1))
  const f = (Math.cos(p1) * t(p1) ** n) / n
  const r0 = f / t(p0) ** n
  return ([lon, lat]) => {
    const r = f / t(radians(lat)) ** n
    const a = n * (radians(lon) - l0)
    return { x: r * Math.sin(a), y: r * Math.cos(a) - r0 }
  }
}

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

export function plate(latitude: number): Project {
  const k = Math.cos(radians(latitude))
  return ([lon, lat]) => ({ x: lon * k, y: -lat })
}

export function boundsOf(points: readonly Point[]): Rect {
  return {
    left: Math.min(...points.map(p => p.x)),
    top: Math.min(...points.map(p => p.y)),
    right: Math.max(...points.map(p => p.x)),
    bottom: Math.max(...points.map(p => p.y)),
  }
}

// Fits the outer rings into a box `width` wide, under a title, centred; without a height the box is as tall as the drawing needs.
export function insetProjection(project: Project, shapes: readonly Shape[], { left, top, width }: Box, height: number | null, margin: number, title: number): { to: Project; frame: Rect } {
  const { left: x0, top: y0, right: x1, bottom: y1 } = boundsOf(shapes.flatMap(shape => shape.flatMap(polygon => polygon.outer.map(project))))
  const k = height === null ? (width - 2 * margin) / (x1 - x0) : Math.min((width - 2 * margin) / (x1 - x0), (height - margin - title) / (y1 - y0))
  const tall = height ?? (y1 - y0) * k + margin + title
  const dx = left + (width - (x1 - x0) * k) / 2 - x0 * k
  const dy = top + title + (tall - title - margin - (y1 - y0) * k) / 2 - y0 * k
  return {
    to: lonLat => {
      const { x, y } = project(lonLat)
      return { x: x * k + dx, y: y * k + dy }
    },
    frame: { left, top, right: left + width, bottom: top + tall },
  }
}

type Drawn = { readonly code: ConstituencyCode; readonly point: LonLat; readonly shape: Shape }

export function mapLayout({ map, labels }: Atlas): MapLayout {
  const order = [...labels.keys()].sort(constituencyOrder)
  const drawn = order.flatMap((code): Drawn[] => {
    const place = map.get(code)
    return place ? [{ code, ...place }] : []
  })
  const names = new Map([...labels].map(([code, { department }]) => [departmentOf(code), department]))
  const nameOf = (department: string) => names.get(department) ?? department
  const overseas = Map.groupBy(
    drawn.filter(({ code }) => OVERSEAS.has(departmentOf(code))),
    ({ code }) => departmentOf(code),
  )
  const mainland = drawn.filter(({ code }) => !OVERSEAS.has(departmentOf(code)))
  const paris = mainland.filter(({ code }) => PARIS_AREA.has(departmentOf(code)))
  const abroad = order.filter(code => departmentOf(code) === ABROAD_DEPARTMENT)
  const listed = Map.groupBy(
    order.filter(code => !map.has(code) && departmentOf(code) !== ABROAD_DEPARTMENT),
    departmentOf,
  )

  const conic = lambert()
  const metro = insetProjection(conic, mainland.map(({ shape }) => shape), { left: 0, top: 0, width: MAINLAND.width }, null, MAINLAND.margin, MAINLAND.title)
  const side = MAINLAND.width + GAP
  const parisInset = insetProjection(conic, paris.map(({ shape }) => shape), { left: side, top: 0, width: SIDE }, PARIS.height, PARIS.margin, PARIS.title)
  const cellsTop = PARIS.height + GAP
  const cellAt = (index: number): Box => ({
    left: side + (index % CELL.across) * (CELL.size + CELL.gapX),
    top: cellsTop + Math.floor(index / CELL.across) * (CELL.size + CELL.gapY),
    width: CELL.size,
  })
  const overseasInsets = [...overseas].map(([department, places], index): Inset & { readonly department: string } => {
    const latitudes = places.map(({ point }) => point[1])
    const project = plate((Math.min(...latitudes) + Math.max(...latitudes)) / 2)
    return { department, places, ...insetProjection(project, places.map(({ shape }) => shape), cellAt(index), CELL.size, CELL.margin, CELL.title) }
  })
  const abroadBox = rectOf(cellAt(overseas.size))
  const cellRows = Math.ceil((overseas.size + 1) / CELL.across)
  const listTop = cellsTop + cellRows * CELL.size + (cellRows - 1) * CELL.gapY + GAP

  const pointOf = new Map<ConstituencyCode, Point>()
  const separation = 2 * RADIUS + SPREAD_GAP
  const parisCodes = new Set(paris.map(({ code }) => code))
  const insets: Inset[] = [
    { places: mainland, to: metro.to, frame: metro.frame },
    { places: paris, to: parisInset.to, frame: parisInset.frame },
    ...overseasInsets,
  ]
  for (const [index, { places, to }] of insets.entries()) {
    const dotted = index === 0 ? places.filter(({ code }) => !parisCodes.has(code)) : places
    for (const { code, x, y } of spreadPoints(dotted.map(({ code, point }) => ({ code, ...to(point) })), separation).points) pointOf.set(code, rounded({ x, y }))
  }
  for (const [k, code] of abroad.entries())
    pointOf.set(code, {
      x: abroadBox.left + LIST.left + RADIUS + (k % ABROAD.across) * ABROAD.step,
      y: abroadBox.top + ABROAD.title + RADIUS + ABROAD.below + Math.floor(k / ABROAD.across) * ABROAD.step,
    })
  const texts: MapText[] = []
  const frames: Rect[] = [parisInset.frame, ...overseasInsets.map(inset => inset.frame), abroadBox]
  const title = (frame: Rect, text: string) => texts.push({ at: { x: frame.left + TITLE_AT.x, y: frame.top + TITLE_AT.y }, text, kind: "title" })
  title(parisInset.frame, PARIS_TITLE)
  for (const inset of overseasInsets) title(inset.frame, nameOf(inset.department))
  title(abroadBox, ABROAD_TITLE)
  let height = Math.max(metro.frame.bottom, abroadBox.bottom)
  if (listed.size > 0) {
    const widest = Math.max(LIST.dotsBeforeLabel, ...[...listed.values()].map(codes => codes.length))
    const step = 2 * RADIUS + LIST.dotGap
    const list = { left: side, top: listTop, right: side + SIDE, bottom: listTop + LIST.title + listed.size * LIST.row + LIST.end }
    frames.push(list)
    title(list, LIST_TITLE)
    for (const [row, [department, codes]] of [...listed].entries()) {
      const y = list.top + LIST.title + LIST.row / 2 + row * LIST.row
      for (const [k, code] of codes.entries()) pointOf.set(code, { x: list.left + LIST.left + RADIUS + k * step, y })
      texts.push({ at: { x: list.left + LIST.left + widest * step + LIST.labelGap, y }, text: nameOf(department), kind: "item" })
    }
    height = Math.max(height, list.bottom)
  }

  const parisOnMainland = paris.length > 0 ? boundsOf(paris.flatMap(({ shape }) => shape.flatMap(polygon => polygon.outer.map(metro.to)))) : null
  return {
    width: side + SIDE,
    height,
    radius: RADIUS,
    rowGap: LIST.row,
    pointOf,
    order,
    frames,
    land: insets.map(({ places, to }) => places.map(({ shape }) => shapePath(shape, to)).join("")).join(""),
    borders: insets.map(({ places, to }) => departmentBorders(places, to)).join(""),
    zoomed: parisOnMainland && {
      left: parisOnMainland.left - ZOOMED_PAD,
      top: parisOnMainland.top - ZOOMED_PAD,
      right: parisOnMainland.right + ZOOMED_PAD,
      bottom: parisOnMainland.bottom + ZOOMED_PAD,
    },
    texts,
  }
}

function rectOf({ left, top, width }: Box): Rect {
  return { left, top, right: left + width, bottom: top + width }
}

function rounded({ x, y }: Point): Point {
  return { x: Math.round(x * DECIMALS) / DECIMALS, y: Math.round(y * DECIMALS) / DECIMALS }
}

function pair(point: Point): string {
  const { x, y } = rounded(point)
  return `${x} ${y}`
}

export function ringPath(ring: Ring, to: Project): string {
  const pairs: string[] = []
  for (const lonLat of ring) {
    const next = pair(to(lonLat))
    if (next !== pairs.at(-1)) pairs.push(next)
  }
  if (pairs.at(-1) === pairs[0]) pairs.pop()
  return pairs.length < 3 ? "" : `M${pairs.join(" ")}Z`
}

export function shapePath(shape: Shape, to: Project): string {
  return shape.flatMap(({ outer, holes }) => [outer, ...holes].map(ring => ringPath(ring, to))).join("")
}

// Where two departments meet, their constituencies share the same vertices, so a border is an edge found in both.
export function departmentBorders(places: readonly Pick<Drawn, "code" | "shape">[], to: Project): string {
  const edges = new Map<string, { readonly from: LonLat; readonly onto: LonLat; readonly departments: Set<string> }>()
  for (const { code, shape } of places)
    for (const { outer, holes } of shape)
      for (const ring of [outer, ...holes])
        for (const [from, onto] of segments(ring)) {
          const key = JSON.stringify([String(from), String(onto)].sort())
          let edge = edges.get(key)
          if (edge === undefined) {
            edge = { from, onto, departments: new Set() }
            edges.set(key, edge)
          }
          edge.departments.add(departmentOf(code))
        }
  let path = ""
  let last: string | null = null
  for (const { from, onto, departments } of edges.values()) {
    if (departments.size < 2) {
      last = null
      continue
    }
    const [start, end] = [pair(to(from)), pair(to(onto))]
    path += last === start ? ` ${end}` : `M${start} ${end}`
    last = end
  }
  return path
}

function segments(ring: Ring): (readonly [LonLat, LonLat])[] {
  const pairs: (readonly [LonLat, LonLat])[] = []
  let previous: LonLat | null = null
  for (const point of ring) {
    if (previous) pairs.push([previous, point])
    previous = point
  }
  return pairs
}
