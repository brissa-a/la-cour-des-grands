import type { ConstituencyCode } from "../address/codes.ts"
import type { Atlas } from "../data/constituencyMap.ts"
import type { DeputyId } from "../data/deputyId.ts"
import { dots, type Glyph } from "../glyph/glyph.ts"
import type { Rect } from "../preview/placement.ts"
import type { Places, Point } from "../sources/shapes.ts"
import { defineForm, NO_HOLLOW, type Fit, type Framed, type Scene, type Screen } from "./form.ts"
import { departmentOf, mapLayout, type MapLayout } from "./mapLayout.ts"

// From the approved mockup: the territories' names never grow past 12 px on a computer, 11 on a phone, nor past their row.
const TEXT_PX: Readonly<Record<Screen, number>> = { desktop: 12, phone: 11 }
const ROW_EM = 1.15
const SNAP_RADII = 1.5

const layouts = new WeakMap<Atlas, MapLayout>()

export function layoutOf(atlas: Atlas): MapLayout {
  const known = layouts.get(atlas)
  if (known) return known
  const layout = mapLayout(atlas)
  layouts.set(atlas, layout)
  return layout
}

export function mapRatio(atlas: Atlas): number {
  const { width, height } = layoutOf(atlas)
  return width / height
}

export function vacantPoints({ held, atlas }: Pick<Places, "held" | "atlas">): Point[] {
  return [...layoutOf(atlas).pointOf].flatMap(([code, point]) => (held.has(code) ? [] : [point]))
}

export function placeMap({ main: { codeOf, held, atlas } }: { readonly main: Places }, { frame }: Framed): Scene {
  const layout = layoutOf(atlas)
  const fit = fitted(layout, frame.area)
  const onFrame = ({ x, y }: Point): Point => ({ x: fit.offset.x + fit.scale * x, y: fit.offset.y + fit.scale * y })
  const placed = [...codeOf].flatMap(([id, code]): [DeputyId, ConstituencyCode, Point][] => {
    const point = layout.pointOf.get(code)
    return point ? [[id, code, point]] : []
  })
  const radius = layout.radius * fit.scale
  return {
    card: "above",
    radius,
    snap: SNAP_RADII * radius,
    dots: new Map(placed.map(([id, , point]) => [id, onFrame(point)])),
    hollow: NO_HOLLOW,
    marks: [
      {
        kind: "map",
        layout,
        empty: vacantPoints({ held, atlas }),
        textSize: Math.min((TEXT_PX[frame.screen] * frame.px) / fit.scale, layout.rowGap / ROW_EM),
        fit,
      },
    ],
    hub: null,
    lines: byDepartment(layout.order, placed),
    where: () => null,
  }
}

function fitted({ width, height }: MapLayout, area: Rect): Fit {
  const scale = Math.min((area.right - area.left) / width, (area.bottom - area.top) / height)
  return { scale, offset: { x: (area.left + area.right - scale * width) / 2, y: (area.top + area.bottom - scale * height) / 2 } }
}

function byDepartment(order: readonly ConstituencyCode[], placed: readonly (readonly [DeputyId, ConstituencyCode, Point])[]): DeputyId[][] {
  const idOf = new Map(placed.map(([id, code]) => [code, id]))
  const lines = Map.groupBy(
    order.flatMap(code => {
      const id = idOf.get(code)
      return id === undefined ? [] : [{ id, department: departmentOf(code) }]
    }),
    ({ department }) => department,
  )
  return [...lines.values()].map(line => line.map(({ id }) => id))
}

const GLYPH: Glyph = dots(1.3, [[11, 3.5], [15, 5], [18.5, 7], [6.5, 6], [10, 8], [14, 9.5], [19.5, 11.5], [4, 10.5], [8, 12], [12, 13], [16.5, 14.5], [6, 16], [10.5, 17.5], [15, 19], [21, 19.5]])

export const map = defineForm({ glyph: GLYPH, slots: { main: ["places"] }, ordered: false, place: placeMap })
