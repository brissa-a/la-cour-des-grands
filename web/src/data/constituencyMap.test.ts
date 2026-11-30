import assert from "node:assert/strict"
import { test } from "node:test"
import { PLACE, SEAT } from "../sources/shapes.ts"
import { parseCatalog } from "./catalog.ts"
import { loadConstituencyMap, parseConstituencyMap, positionsOf } from "./constituencyMap.ts"

const ring = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]
const hole = [[0.2, 0.2], [0.2, 0.4], [0.4, 0.4], [0.2, 0.2]]
const islet = [[3, 3], [4, 3], [4, 4], [3, 3]]

const feature = (properties: object, geometry: object = { type: "MultiPolygon", coordinates: [[ring, hole], [islet]] }) => ({ type: "Feature", properties, geometry })
const collection = (...features: unknown[]) => ({ type: "FeatureCollection", features })
const place = (constituency: unknown, point_lon: unknown = 0.5, point_lat: unknown = 0.6) => ({ constituency, point_lon, point_lat })

test("each constituency of the map reads its point and its polygons, holes kept with their outer ring", () => {
  const map = parseConstituencyMap(collection(feature(place("75-1", 2.3372, 48.8627)), feature(place("971-2", -61.5, 16.2), { type: "MultiPolygon", coordinates: [[islet]] })))
  assert.deepEqual([...map.keys()], ["75-1", "971-2"])
  assert.deepEqual([...map.values()], [
    { point: [2.3372, 48.8627], shape: [{ outer: ring, holes: [hole] }, { outer: islet, holes: [] }] },
    { point: [-61.5, 16.2], shape: [{ outer: islet, holes: [] }] },
  ])
})

test("a map that is not a list of features, or a feature without its constituency, point or polygons, stops the reading and names the feature", () => {
  const refused: readonly (readonly [unknown, RegExp])[] = [
    [null, /^Error: constituencies\/map\.geojson: not a FeatureCollection$/],
    [{ type: "Feature", features: [] }, /not a FeatureCollection/],
    [{ type: "FeatureCollection", features: {} }, /not a FeatureCollection/],
    [collection(null), /^Error: constituencies\/map\.geojson: feature 0 is not a Feature$/],
    [collection({ type: "Feature", properties: place("75-1") }), /feature 0 is not a Feature/],
    [collection({ type: "Feature", geometry: { type: "MultiPolygon", coordinates: [[ring]] } }), /feature 0 is not a Feature/],
    [collection(feature(place("75-1")), feature(place("75-100"))), /^Error: constituencies\/map\.geojson: feature 1 has no valid constituency$/],
    [collection(feature(place(751))), /feature 0 has no valid constituency/],
    [collection(feature(place(["75-1"]))), /feature 0 has no valid constituency/],
    [collection(feature(place("75-1")), feature(place("75-1"))), /^Error: constituencies\/map\.geojson: feature 1 repeats constituency 75-1$/],
    [collection(feature(place("75-1", "2.3"))), /^Error: constituencies\/map\.geojson: feature 0 has no point_lon and point_lat$/],
    [collection(feature(place("75-1", 2.3, null))), /feature 0 has no point_lon and point_lat/],
    [collection(feature(place("75-1", Infinity))), /feature 0 has no point_lon and point_lat/],
    [collection(feature(place("75-1", 2.3, Number.NaN))), /feature 0 has no point_lon and point_lat/],
    [collection(feature(place("75-1"), { type: "Polygon", coordinates: [ring] })), /^Error: constituencies\/map\.geojson: feature 0 is not a MultiPolygon$/],
    [collection(feature(place("75-1"), { type: "MultiPolygon", coordinates: [] })), /^Error: constituencies\/map\.geojson: feature 0 has invalid coordinates$/],
    [collection(feature(place("75-1"), { type: "MultiPolygon", coordinates: [[[[0, 0], [1, 1], [0, 0]]]] })), /feature 0 has invalid coordinates/],
  ]
  for (const [json, message] of refused) assert.throws(() => parseConstituencyMap(json), message, JSON.stringify(json))
})

test("the map is read from its file in the data version", async () => {
  const asked: string[] = []
  const map = await loadConstituencyMap(path => {
    asked.push(path)
    return Promise.resolve(JSON.stringify(collection(feature(place("33-2")))))
  })
  assert.deepEqual(asked, ["constituencies/map.geojson"])
  assert.deepEqual([...map.keys()], ["33-2"])
})

test("the deputies can be placed on the map only when the data version publishes it, and always at their seats", () => {
  const catalog = (...files: string[]) => parseCatalog({ files: files.map(file => ({ file, entity: "x", features: [] })) })
  assert.deepEqual(positionsOf(catalog("deputies/init.csv", "constituencies/map.geojson")), [SEAT, PLACE])
  assert.deepEqual(positionsOf(catalog("deputies/init.csv", "communes/constituency-contours.geojson")), [SEAT])
})
