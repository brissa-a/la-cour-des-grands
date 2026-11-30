import assert from "node:assert/strict";
import { test } from "node:test";
import { type Polygon, type Position, type Ring, containsPoint, edgeDistanceMeters } from "./geometry.ts";
import { interiorPoint } from "./interiorPoint.ts";

const METERS_PER_DEGREE = 111_320;
const [LON, LAT] = [2, 0.5];

const at = (lon: number, lat: number): Position => [LON + lon, LAT + lat];
const ring = (...positions: Position[]): Ring => [...positions, ...positions.slice(0, 1)];
const one = (outer: Ring, ...holes: Ring[]): Polygon[] => [{ outer, holes }];
const metersBetween = ([a, b]: Position, [c, d]: Position) =>
  Math.hypot((a - c) * Math.cos((b * Math.PI) / 180) * METERS_PER_DEGREE, (b - d) * METERS_PER_DEGREE);

test("the point of a right triangle is its incenter, whichever corner holds the right angle", () => {
  const leg = 0.03;
  const r = (leg + 2 * leg - Math.hypot(leg, 2 * leg)) / 2;
  const cases: [Ring, Position][] = [
    [ring(at(0, 0), at(2 * leg, 0), at(0, leg)), at(r, r)],
    [ring(at(0, 0), at(2 * leg, 0), at(2 * leg, leg)), at(2 * leg - r, r)],
    [ring(at(0, leg), at(2 * leg, leg), at(0, 0)), at(r, leg - r)],
    [ring(at(2 * leg, 0), at(2 * leg, leg), at(0, leg)), at(2 * leg - r, leg - r)],
    [ring(at(0, 0), at(leg, 0), at(0, 2 * leg)), at(r, r)],
    [ring(at(0, 2 * leg), at(leg, 2 * leg), at(0, 0)), at(r, 2 * leg - r)],
  ];
  for (const [outer, incenter] of cases) {
    const meters = metersBetween(interiorPoint(one(outer), 0.001), incenter);
    assert.ok(meters < 0.5, `${meters} m from the incenter`);
  }
});

test("a shape with a whole line of best places gets the middle of its bounding box", () => {
  const meters = metersBetween(interiorPoint(one(ring(at(0, 0), at(0.06, 0), at(0.06, 0.01), at(0, 0.01))), 1), at(0.03, 0.005));
  assert.ok(meters < 1e-6, `${meters} m from the middle`);
});

test("the point keeps clear of a hole, as far from every edge as the polygon allows", () => {
  const polygons = one(ring(at(0, 0), at(0.04, 0), at(0.04, 0.04), at(0, 0.04)), ring(at(0.01, 0.01), at(0.01, 0.03), at(0.03, 0.03), at(0.03, 0.01)));
  const point = interiorPoint(polygons, 1);
  assert.equal(containsPoint(polygons, point), true);
  const clearance = edgeDistanceMeters(polygons, point);
  assert.ok(clearance > 0.005 * METERS_PER_DEGREE - 2, `${clearance} m from the edges`);
});

test("of several polygons, the point lies in the one with the most room", () => {
  const islet: Polygon = { outer: ring(at(0, 0), at(0.002, 0), at(0.002, 0.002), at(0, 0.002)), holes: [] };
  const island: Polygon = { outer: ring(at(0.1, 0), at(0.13, 0), at(0.13, 0.01), at(0.1, 0.01)), holes: [] };
  const point = interiorPoint([islet, island], 1);
  assert.equal(containsPoint([island], point), true);
  assert.ok(edgeDistanceMeters([island], point) > 0.005 * METERS_PER_DEGREE - 2);
});

test("between two islands with as much room, the point goes to the western one, searched first", () => {
  const square = (west: number): Polygon => ({ outer: ring([west, 0.5], [west + 0.25, 0.5], [west + 0.25, 0.75], [west, 0.75]), holes: [] });
  const [lon] = interiorPoint([square(2.5), square(2)], 1);
  assert.ok(lon < 2.25, `${lon}`);
});

test("far north, a square on the ground, twice as wide in degrees as it is tall, has its point at its center", () => {
  const point = interiorPoint(one(ring([0, 60], [0.04, 60], [0.04, 60.02], [0, 60.02])), 1);
  const meters = metersBetween(point, [0.02, 60.01]);
  assert.ok(meters < 5, `${meters} m from the center`);
});

test("a precision coarser than the first guess's margin keeps the middle of the bounding box", () => {
  const polygons = one(ring(at(0, 0), at(0.04, 0), at(0.01, 0.03)));
  const middle: Position = [(LON + LON + 0.04) / 2, (LAT + LAT + 0.03) / 2];
  const meters = edgeDistanceMeters(polygons, middle);
  const half = Math.max(LON + 0.04 - LON, LAT + 0.03 - LAT) / 2;
  const margin = meters + half * Math.SQRT2 * METERS_PER_DEGREE - meters;
  assert.deepEqual(interiorPoint(polygons, margin), middle);
  assert.notDeepEqual(interiorPoint(polygons, margin - 1), middle);
});

test("a coarser precision stops sooner, within that precision of the best clearance", () => {
  const polygons = one(ring(at(0, 0), at(0.04, 0), at(0, 0.03)));
  const clearance = edgeDistanceMeters(polygons, interiorPoint(polygons, 300));
  assert.ok(clearance > 0.01 * METERS_PER_DEGREE - 300, `${clearance} m from the edges`);
  assert.ok(clearance < 0.01 * METERS_PER_DEGREE - 10, `${clearance} m from the edges: no coarser than a fine search`);
});

test("no point is placed without an area", () => {
  assert.throws(() => interiorPoint([], 1), /No area/);
  assert.throws(() => interiorPoint(one(ring(at(0, 0), at(1, 0), at(2, 0))), 1), /No area/);
  assert.throws(() => interiorPoint(one(ring(at(0, 0), at(0, 1), at(0, 2))), 1), /No area/);
});
