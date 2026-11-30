import { type Polygon, type Position, containsPoint, edgeDistanceMeters } from "./geometry.ts";

const METERS_PER_DEGREE = 111_320;

type Cell = { readonly center: Position; readonly half: number; readonly meters: number };

const cellAt = (polygons: readonly Polygon[], center: Position, half: number): Cell => ({
  center,
  half,
  meters: (containsPoint(polygons, center) ? 1 : -1) * edgeDistanceMeters(polygons, center),
});

// No point of a cell is farther from the edges than its center plus its half diagonal, a degree of longitude being at most one of latitude.
const farthestWithin = (cell: Cell) => cell.meters + cell.half * Math.SQRT2 * METERS_PER_DEGREE;

// Polylabel: the point of the polygons farthest from their edges, to the precision.
export function interiorPoint(polygons: readonly Polygon[], precisionMeters: number): Position {
  const lons = polygons.flatMap((p) => p.outer.map(([lon]) => lon));
  const lats = polygons.flatMap((p) => p.outer.map(([, lat]) => lat));
  const [west, east, south, north] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  if (!(east > west && north > south)) throw new Error("No area to place a point in");
  const root = cellAt(polygons, [(west + east) / 2, (south + north) / 2], Math.max(east - west, north - south) / 2);
  const queue = [root];
  let best = root;
  for (const cell of queue) {
    if (cell.meters > best.meters) best = cell;
    if (farthestWithin(cell) - best.meters <= precisionMeters) continue;
    const half = cell.half / 2;
    const [lon, lat] = cell.center;
    for (const childLon of [lon - half, lon + half]) {
      for (const childLat of [lat - half, lat + half]) queue.push(cellAt(polygons, [childLon, childLat], half));
    }
  }
  return best.center;
}
