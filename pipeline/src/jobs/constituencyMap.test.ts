import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { renderGeojson } from "../core/geojson.ts";
import { constituencyCode } from "./address/codes.ts";
import { constituencyMapGeojson } from "./constituencyMap.ts";

const outer = [
  [2.3, 48.8],
  [2.4, 48.8],
  [2.4, 48.9],
  [2.3, 48.9],
  [2.3, 48.8],
] as const;
const hole = [
  [2.33, 48.83],
  [2.33, 48.86],
  [2.36, 48.86],
  [2.33, 48.83],
] as const;
const islet = [
  [-0.6, 44.8],
  [-0.5, 44.8],
  [-0.5, 44.9],
  [-0.6, 44.8],
] as const;

test("the map is published as constituencies/map.geojson, one feature per constituency keyed by its code, then its point's longitude and latitude as numbers, around its contour", async () => {
  const places = [
    { constituency: constituencyCode("75-1"), point: [2.3372, 48.8627] as const, polygons: [{ outer, holes: [hole] }] },
    { constituency: constituencyCode("33-2"), point: [-0.55, 44.85] as const, polygons: [{ outer: islet, holes: [] }] },
  ];
  const { published, content } = await renderGeojson(constituencyMapGeojson, places, {});
  assert.equal(
    new TextDecoder().decode(content),
    '{"type":"FeatureCollection","features":[\n' +
      '{"type":"Feature","properties":{"constituency":"75-1","point_lon":2.3372,"point_lat":48.8627},' +
      `"geometry":{"type":"MultiPolygon","coordinates":[[${JSON.stringify(outer)},${JSON.stringify(hole)}]]}},\n` +
      '{"type":"Feature","properties":{"constituency":"33-2","point_lon":-0.55,"point_lat":44.85},' +
      `"geometry":{"type":"MultiPolygon","coordinates":[[${JSON.stringify(islet)}]]}}` +
      "\n]}\n",
  );
  assert.deepEqual(published, {
    file: "constituencies/map.geojson",
    entity: "constituency",
    key: "constituency",
    rows: 2,
    size: content.length,
    gzipSize: gzipSync(content).length,
    features: [
      { title: "Longitude du point", type: "number", column: "point_lon" },
      { title: "Latitude du point", type: "number", column: "point_lat" },
    ],
    geometry: "MultiPolygon",
  });
});
