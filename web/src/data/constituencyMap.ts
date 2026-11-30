import { constituencyCode, type ConstituencyCode } from "../address/codes.ts"
import { multiPolygon } from "../address/contours.ts"
import type { LonLat, Shape } from "../address/geometry.ts"
import type { Catalog } from "./catalog.ts"
import { isList, isRecord } from "./json.ts"
import type { ConstituencyLabel } from "./person.ts"
import { PLACE, SEAT, type Positional } from "../sources/shapes.ts"
import type { ReadText } from "./source.ts"

export const MAP_FILE = "constituencies/map.geojson"

export type MapPlace = { readonly point: LonLat; readonly shape: Shape }

export type ConstituencyMap = ReadonlyMap<ConstituencyCode, MapPlace>

// Every constituency, with or without a contour, and the department it belongs to: the map lists those it cannot draw.
export type Atlas = { readonly map: ConstituencyMap; readonly labels: ReadonlyMap<ConstituencyCode, ConstituencyLabel> }

export function positionsOf(catalog: Catalog): readonly Positional[] {
  return catalog.files.some(file => file.file === MAP_FILE) ? [SEAT, PLACE] : [SEAT]
}

export async function loadConstituencyMap(read: ReadText): Promise<ConstituencyMap> {
  return parseConstituencyMap(JSON.parse(await read(MAP_FILE)))
}

export function parseConstituencyMap(json: unknown): ConstituencyMap {
  if (!isRecord(json) || json.type !== "FeatureCollection" || !isList(json.features)) throw invalid("not a FeatureCollection")
  const places = new Map<ConstituencyCode, MapPlace>()
  for (const [index, feature] of json.features.entries()) {
    const where = `feature ${index}`
    if (!isRecord(feature) || !isRecord(feature.properties) || !isRecord(feature.geometry)) throw invalid(`${where} is not a Feature`)
    const { constituency, point_lon, point_lat } = feature.properties
    const code = typeof constituency === "string" ? constituencyCode(constituency) : null
    if (code === null) throw invalid(`${where} has no valid constituency`)
    if (places.has(code)) throw invalid(`${where} repeats constituency ${code}`)
    if (!finite(point_lon) || !finite(point_lat)) throw invalid(`${where} has no point_lon and point_lat`)
    if (feature.geometry.type !== "MultiPolygon") throw invalid(`${where} is not a MultiPolygon`)
    const shape = multiPolygon(feature.geometry.coordinates)
    if (shape === null) throw invalid(`${where} has invalid coordinates`)
    places.set(code, { point: [point_lon, point_lat], shape })
  }
  return places
}

function finite(value: unknown): value is number {
  return Number.isFinite(value)
}

function invalid(reason: string): Error {
  return new Error(`${MAP_FILE}: ${reason}`)
}
