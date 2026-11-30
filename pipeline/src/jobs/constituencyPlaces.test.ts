import assert from "node:assert/strict";
import { test } from "node:test";
import { type Polygon, type Position, type Ring, containsPoint, edgeDistanceMeters } from "../core/geometry.ts";
import { type ConstituencyCode, constituencyCode } from "./address/codes.ts";
import { job } from "../core/job.ts";
import { constituencyMapJob, constituencyPlaces, simplifyMeters } from "./constituencyPlaces.ts";

const KILOMETERS_PER_DEGREE = 111.32;
const NORTH = 60;

const ring = (...positions: Position[]): Ring => [...positions, ...positions.slice(0, 1)];

const squareOnGround = (west: number, south: number, kilometers: number): Ring => {
  const dLat = kilometers / KILOMETERS_PER_DEGREE;
  const dLon = dLat / Math.cos((south * Math.PI) / 180);
  return ring([west, south], [west + dLon, south], [west + dLon, south + dLat], [west, south + dLat]);
};

const polygon = (outer: Ring, ...holes: Ring[]): Polygon => ({ outer, holes });

const places = (...shapes: [string, Polygon[]][]) =>
  constituencyPlaces(new Map(shapes.map(([code, polygons]): [ConstituencyCode, Polygon[]] => [constituencyCode(code), polygons])));

const only = (shapes: Polygon[]) => {
  const [place] = places(["33-1", shapes]);
  if (place === undefined) throw new Error("No place");
  return place;
};

const mainland = polygon(squareOnGround(0, NORTH, 20));

test("places come in constituency order, departments then numbers", () => {
  const codes = places(["971-1", [mainland]], ["2A-1", [mainland]], ["01-10", [mainland]], ["01-2", [mainland]]).map((p) => p.constituency);
  assert.deepEqual(codes, ["01-2", "01-10", "2A-1", "971-1"]);
});

test("islands under half a square kilometer on the ground are left out, larger ones kept", () => {
  const kept = polygon(squareOnGround(1, NORTH, Math.sqrt(0.55)));
  const { polygons } = only([mainland, polygon(squareOnGround(1, NORTH + 0.1, Math.sqrt(0.45))), kept]);
  assert.equal(polygons.length, 2);
  assert.ok(containsPoint(polygons, [1.0001, NORTH + 0.0001]));
});

test("a constituency made only of islets keeps the largest", () => {
  const smaller = polygon(squareOnGround(0, NORTH, 0.2));
  const largest = polygon(squareOnGround(1, NORTH, 0.3));
  const small = polygon(squareOnGround(2, NORTH, 0.25));
  const { polygons } = only([smaller, largest, small]);
  assert.equal(polygons.length, 1);
  assert.ok(containsPoint(polygons, [1.0001, NORTH + 0.0001]));
});

const halfSquareKilometer = ring([0, 0], [0.01, 0], [0, 0.008069629671137415]);

test("an island or a lake of exactly half a square kilometer is kept", () => {
  const { polygons } = only([polygon(squareOnGround(1, 0, 20)), polygon(halfSquareKilometer)]);
  assert.equal(polygons.length, 2);
  const lakes = only([polygon(squareOnGround(-0.05, -0.05, 20), halfSquareKilometer)]).polygons;
  assert.deepEqual(
    lakes.map((p) => p.holes.length),
    [1],
  );
});

test("islands and lakes over half a square kilometer that simplification flattens are left out", () => {
  const strip = (west: number, south: number) => ring([west, south], [west + 0.027, south], [west + 0.027, south + 0.0018], [west, south + 0.0018]);
  const { polygons } = only([polygon(squareOnGround(0, 0, 40), strip(0.1, 0.1)), polygon(strip(1, 0))]);
  assert.deepEqual(
    polygons.map((p) => p.holes.length),
    [0],
  );
});

test("lakes under half a square kilometer on the ground are filled, larger ones kept", () => {
  const lake = squareOnGround(0.05, NORTH + 0.05, Math.sqrt(0.55));
  const pond = squareOnGround(0.2, NORTH + 0.1, Math.sqrt(0.45));
  const { polygons } = only([polygon(squareOnGround(0, NORTH, 20), lake, pond)]);
  assert.deepEqual(
    polygons.map((p) => p.holes.length),
    [1],
  );
  assert.equal(containsPoint(polygons, [0.0501, NORTH + 0.0501]), false);
  assert.equal(containsPoint(polygons, [0.2001, NORTH + 0.1001]), true);
});

test("a contour is simplified to 1.5 % of its constituency's width, islands counted, between 25 and 500 m", () => {
  const near = (meters: number, expected: number) => assert.ok(Math.abs(meters - expected) < 1, `${meters} m`);
  near(simplifyMeters([polygon(squareOnGround(0, NORTH, 20))]), 300);
  near(simplifyMeters([polygon(squareOnGround(0, NORTH, 10)), polygon(squareOnGround(1, NORTH, 10))]), 15 * Math.sqrt(200));
  near(simplifyMeters([polygon(squareOnGround(0, NORTH, 1.5))]), 25);
  near(simplifyMeters([polygon(squareOnGround(0, NORTH, 40))]), 500);
});

test("contours lose the bends within their tolerance and keep the larger ones, at 4 decimals", () => {
  const kilometers = (km: number) => km / KILOMETERS_PER_DEGREE;
  const outer = ring([0, 0], [kilometers(10), kilometers(-0.25)], [kilometers(20), 0], [kilometers(20.35), kilometers(10)], [kilometers(20), kilometers(20)], [0, kilometers(20)]);
  const { polygons } = only([polygon(outer)]);
  assert.deepEqual(
    polygons.map((p) => p.outer.length),
    [6],
  );
  assert.deepEqual(polygons[0]?.outer[2], [0.1828, 0.0898]);
});

test("neighbouring constituencies keep one border, drawn twice a fraction of a meter apart, at the finer one's tolerance", () => {
  const meter = 1 / (KILOMETERS_PER_DEGREE * 1000);
  const city = ring([0, 0], [0.05, 0], [0.052, 0.05], [0.05, 0.1], [0, 0.1]);
  const country = ring([0.05 + 0.4 * meter, 0], [0.5, 0], [0.5, 0.1], [0.05 + 0.4 * meter, 0.1], [0.052, 0.05]);
  const [small, large] = places(["75-1", [polygon(city)]], ["77-1", [polygon(country)]]);
  const border = (place: typeof small) => new Set(place?.polygons[0]?.outer.filter(([lon]) => lon > 0.04 && lon < 0.06).map((p) => p.join(" ")));
  assert.deepEqual(border(small), new Set(["0.05 0", "0.052 0.05", "0.05 0.1"]));
  assert.deepEqual(border(large), border(small));
});

test("a constituency too small to outlive rounding to 4 decimals stops the build", () => {
  assert.throws(() => only([polygon(ring([0, 0], [0.00002, 0], [0.00002, 0.00002], [0, 0.00002]))]), /33-1 has no contour left/);
});

test("each constituency's point is inside its contour, as far as can be from its edges, at 4 decimals", () => {
  const { point, polygons } = only([mainland, polygon(squareOnGround(1, NORTH, 1))]);
  const clearance = edgeDistanceMeters(polygons, point);
  assert.ok(containsPoint(polygons, point));
  assert.ok(clearance > 9_900, `${clearance} m from the edges`);
  assert.deepEqual(
    point.map((v) => Math.round(v * 1e4) / 1e4),
    point,
  );
});

test("a point that rounding would push out of a contour too thin for it stops the build", () => {
  const thin = 0.00004;
  const chevron = ring([0, 0], [0.05, 0.02], [0.1, 0], [0.1, thin], [0.05, 0.02 + thin], [0, thin]);
  assert.throws(() => only([polygon(chevron)]), /^Error: 33-1: its point -?\d+\.\d+, -?\d+\.\d+ falls outside its contour$/);
});

test("the map job builds the places from the shapes job, under the name its log line gives", async () => {
  const shapes = job({ name: "shapes", dependencies: {}, run: () => new Map([[constituencyCode("33-1"), [mainland]]]) });
  const map = constituencyMapJob(shapes);
  assert.equal(map.name, "constituency map");
  assert.deepEqual(await map.result(), places(["33-1", [mainland]]));
});
