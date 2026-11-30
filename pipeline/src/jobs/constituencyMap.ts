import { entity } from "../core/entity.ts";
import { geojson, geojsonFile } from "../core/geojson.ts";
import { type ConstituencyPlace, constituencyMap } from "./constituencyPlaces.ts";

const constituency = entity({
  name: "constituency",
  folder: "constituencies",
  key: "constituency",
  rows: constituencyMap,
  id: (place: ConstituencyPlace) => place.constituency,
});

export const constituencyMapGeojson = geojsonFile({
  entity: constituency,
  file: "map.geojson",
  dependencies: {},
  features: {
    point_lon: { title: "Longitude du point", type: "number" },
    point_lat: { title: "Latitude du point", type: "number" },
  },
  properties: ({ point: [lon, lat] }) => ({ point_lon: lon, point_lat: lat }),
  geometry: (place) => place.polygons,
  gzipBudget: 300_000,
});

export const constituencyMapFile = geojson(constituencyMapGeojson);
