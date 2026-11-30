import { type Polygon, type Position, type Ring, containsPoint, ringArea, roundRing, simplifyRing } from "../core/geometry.ts";
import { interiorPoint } from "../core/interiorPoint.ts";
import { type Job, job } from "../core/job.ts";
import { type ConstituencyCode, compareConstituencies } from "./address/codes.ts";
import { constituencyShapes } from "./address/contours.ts";

// Each contour loses at most 1.5 % of its own width, so that an inset blowing up a city looks as drawn as the whole country.
const SIMPLIFY_METERS_PER_KILOMETER = 15;
const SIMPLIFY_METERS = { least: 25, most: 500 };
const DECIMALS = 4;
const MIN_SQUARE_KILOMETERS = 0.5;
const POINT_PRECISION_METERS = 10;
const KILOMETERS_PER_DEGREE = 111.32;

export type ConstituencyPlace = {
  readonly constituency: ConstituencyCode;
  readonly point: Position;
  readonly polygons: readonly Polygon[];
};

const sinusoidal = (ring: Ring): Ring =>
  ring.map(([lon, lat]): Position => [lon * Math.cos((lat * Math.PI) / 180) * KILOMETERS_PER_DEGREE, lat * KILOMETERS_PER_DEGREE]);

const squareKilometers = (ring: Ring): number => Math.abs(ringArea(sinusoidal(ring)));

const simplified = (ring: Ring, meters: number): Ring | null => roundRing(simplifyRing(ring, meters), DECIMALS);

export function simplifyMeters(polygons: readonly Polygon[]): number {
  const width = Math.sqrt(polygons.reduce((sum, p) => sum + squareKilometers(p.outer), 0));
  return Math.min(SIMPLIFY_METERS.most, Math.max(SIMPLIFY_METERS.least, width * SIMPLIFY_METERS_PER_KILOMETER));
}

function mapPolygons(constituency: ConstituencyCode, polygons: readonly Polygon[]): Polygon[] {
  const areas = polygons.map((p) => squareKilometers(p.outer));
  const meters = simplifyMeters(polygons);
  const largest = polygons[areas.indexOf(Math.max(...areas))];
  const kept = polygons.flatMap((polygon, i): Polygon[] => {
    if (polygon !== largest && (areas[i] ?? 0) < MIN_SQUARE_KILOMETERS) return [];
    const outer = simplified(polygon.outer, meters);
    if (outer === null) return [];
    const holes = polygon.holes.filter((hole) => squareKilometers(hole) >= MIN_SQUARE_KILOMETERS).map((hole) => simplified(hole, meters));
    return [{ outer, holes: holes.filter((hole) => hole !== null) }];
  });
  if (kept.length === 0) throw new Error(`${constituency} has no contour left once simplified`);
  return kept;
}

function roundedPoint(constituency: ConstituencyCode, polygons: readonly Polygon[]): Position {
  const scale = 10 ** DECIMALS;
  const [lon, lat] = interiorPoint(polygons, POINT_PRECISION_METERS);
  const point: Position = [Math.round(lon * scale) / scale, Math.round(lat * scale) / scale];
  if (!containsPoint(polygons, point)) throw new Error(`${constituency}: its point ${point.join(", ")} falls outside its contour`);
  return point;
}

export function constituencyPlaces(shapes: Shapes): ConstituencyPlace[] {
  return [...shapes]
    .sort(([a], [b]) => compareConstituencies(a, b))
    .map(([constituency, polygons]) => {
      const simple = mapPolygons(constituency, polygons);
      return { constituency, point: roundedPoint(constituency, simple), polygons: simple };
    });
}

type Shapes = ReadonlyMap<ConstituencyCode, readonly Polygon[]>;

export const constituencyMapJob = (shapes: Job<Shapes>) =>
  job({
    name: "constituency map",
    dependencies: { shapes },
    run: ({ shapes }) => constituencyPlaces(shapes),
  });

export const constituencyMap = constituencyMapJob(constituencyShapes);
