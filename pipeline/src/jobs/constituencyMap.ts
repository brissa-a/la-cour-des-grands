import { entity } from "../core/entity.ts";
import { geojson } from "../core/geojson.ts";
import { type ConstituencyPlace, constituencyMap } from "./constituencyPlaces.ts";

const constituency = entity({
  name: "constituency",
  folder: "constituencies",
  key: "constituency",
  rows: constituencyMap,
  id: (place: ConstituencyPlace) => place.constituency,
});

export const pointColumns = ({ point: [lon, lat] }: ConstituencyPlace) => ({ point_lon: lon, point_lat: lat });

export const constituencyMapFile = geojson({
  entity: constituency,
  file: "map.geojson",
  dependencies: {},
  features: {
    point_lon: { title: "Longitude du point", type: "number" },
    point_lat: { title: "Latitude du point", type: "number" },
  },
  properties: pointColumns,
  geometry: (place) => place.polygons,
  gzipBudget: 300_000,
});
