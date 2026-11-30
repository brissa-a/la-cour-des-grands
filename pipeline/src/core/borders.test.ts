import assert from "node:assert/strict";
import { test } from "node:test";
import { type Polygon, type Position, type Ring } from "./geometry.ts";
import { simplifyRegions } from "./borders.ts";

const METERS_PER_DEGREE = 111_320;
const [LON, LAT] = [-1.2345, -45.0007];

const at = (x: number, y: number): Position => [LON + x / (METERS_PER_DEGREE * Math.cos((LAT * Math.PI) / 180)), LAT + y / METERS_PER_DEGREE];
const ring = (...meters: [number, number][]): Ring => meters.map(([x, y]) => at(x, y));
const region = (toleranceMeters: number, outer: Ring, ...holes: Ring[]) => ({ polygons: [{ outer, holes }], toleranceMeters });
const outers = (regions: readonly { polygons: readonly Polygon[] }[]) => regions.map((r) => r.polygons.map((p) => p.outer));
const keys = (positions: readonly Position[]) => new Set(positions.map((p) => p.join(" ")));
const union = <T>(...sets: Set<T>[]) => new Set(sets.flatMap((set) => [...set]));

const diagonal = (count: number, step: number): [number, number][] =>
  Array.from({ length: count }, (_, k): [number, number] => [k * step + (k % 2) * 3, k * step - (k % 2) * 3]);

test("neighbours keep one border, simplified once to the finer tolerance, wherever their rings start", () => {
  const west = ring([1000, 400], [1040, 1000], [1000, 1600], [1000, 2000], [0, 2000], [0, 0], [1000, 0], [1000, 400]);
  const east = ring([2000, 0], [2000, 2000], [1000, 2000], [1000, 1600], [1040, 1000], [1000, 400], [1000, 0], [2000, 0]);
  assert.deepEqual(outers(simplifyRegions([region(30, west), region(60, east)], 1)), [
    [ring([1000, 2000], [0, 2000], [0, 0], [1000, 0], [1040, 1000], [1000, 2000])],
    [ring([1000, 2000], [1040, 1000], [1000, 0], [2000, 0], [2000, 2000], [1000, 2000])],
  ]);
});

test("a border drawn in opposite directions breaks a tie between two bends the same way on both sides", () => {
  const west = ring([1000, 0], [1100, 1000], [1100, 3000], [1000, 4000], [0, 4000], [0, 0], [1000, 0]);
  const east = ring([1000, 4000], [1100, 3000], [1100, 1000], [1000, 0], [2000, 0], [2000, 4000], [1000, 4000]);
  assert.deepEqual(outers(simplifyRegions([region(80, west), region(80, east)], 1)), [
    [ring([1000, 0], [1100, 1000], [1000, 4000], [0, 4000], [0, 0], [1000, 0])],
    [ring([1000, 4000], [1100, 1000], [1000, 0], [2000, 0], [2000, 4000], [1000, 4000])],
  ]);
});

test("where three regions meet, each border between two of them ends at the meeting point", () => {
  const west = ring([0, 0], [1000, 0], [1000, 1000], [1000, 2000], [0, 2000], [0, 0]);
  const north = ring([1000, 1000], [2000, 1000], [2000, 2000], [1000, 2000], [1000, 1000]);
  const south = ring([1000, 0], [2000, 0], [2000, 1000], [1000, 1000], [1000, 0]);
  assert.deepEqual(outers(simplifyRegions([region(10, west), region(10, north), region(10, south)], 1)), [
    [ring([1000, 0], [1000, 1000], [1000, 2000], [0, 2000], [0, 0], [1000, 0])],
    [ring([1000, 1000], [2000, 1000], [2000, 2000], [1000, 2000], [1000, 1000])],
    [ring([1000, 0], [2000, 0], [2000, 1000], [1000, 1000], [1000, 0])],
  ]);
});

test("a border drawn twice less than the snapping distance apart becomes one, each side taking the other's vertices", () => {
  const west = ring([0, 0], [1000, 0], [1000, 1000], [1000, 2000], [0, 2000], [0, 0]);
  const east = ring([1000.4, 0], [2000, 0], [2000, 2000], [1000.4, 2000], [1000.3, 700], [1000.4, 0]);
  const [[westOuter = []] = [], [eastOuter = []] = []] = outers(simplifyRegions([region(0.1, west), region(0.1, east)], 1));
  const border = keys(ring([1000, 0], [1000.3, 700], [1000, 1000], [1000, 2000]));
  assert.deepEqual(keys(westOuter.filter((p) => border.has(p.join(" ")))), border);
  assert.deepEqual(keys(eastOuter.filter((p) => border.has(p.join(" ")))), border);
  assert.equal(westOuter.length, 7);
  assert.equal(eastOuter.length, 7);
});

test("every vertex within the snapping distance of another region's vertex takes its place, whatever the direction", () => {
  const border = diagonal(1000, 7);
  const offsets: [number, number][] = [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]];
  const near = border.map(([x, y], k): [number, number] => {
    const [dx, dy] = offsets[k % offsets.length] ?? [0, 0];
    return [x + dx, y + dy];
  });
  const west = ring(...border, [0, 7000], [0, 0]);
  const east = ring(...near.toReversed(), [7000, 0], near[near.length - 1] ?? [0, 0]);
  const [[westOuter = []] = [], [eastOuter = []] = []] = outers(simplifyRegions([region(0, west), region(0, east)], 1));
  assert.deepEqual(keys(westOuter), keys(west));
  assert.deepEqual(keys(eastOuter), union(keys(ring(...border)), keys(ring([7000, 0]))));
});

test("a vertex just beyond the snapping distance of another region's vertices and edges keeps its place and adds none", () => {
  const stairs = Array.from({ length: 100 }, (_, k): [number, number][] => [
    [80 * k, 80 * k],
    [80 * k + 40, 80 * k],
    [80 * k + 40, 80 * k + 40],
    [80 * k + 80, 80 * k + 40],
  ]).flat();
  const outward: [number, number][] = [[-1, 1], [1, -1], [-1, 1], [1, -1]];
  const spike = ([x, y]: [number, number], [dx, dy]: [number, number], meters: number) =>
    region(0, ring([x + dx * meters, y + dy * meters], [x + dx * 30 - dy * 10, y + dy * 30 + dx * 10], [x + dx * 30 + dy * 10, y + dy * 30 - dx * 10], [x + dx * meters, y + dy * meters]));
  const spikes = stairs.flatMap((corner, k) => {
    const [x, y] = corner;
    const next = stairs[k + 1];
    if (next === undefined) return [spike(corner, outward[k % 4] ?? [0, 0], 0.75)];
    const side = k % 4 < 2 ? 1 : -1;
    const normal: [number, number] = next[1] === y ? [0, side] : [side, 0];
    return [spike(corner, outward[k % 4] ?? [0, 0], 0.75), spike([(x + next[0]) / 2, (y + next[1]) / 2], normal, 1.1)];
  });
  const west = ring(...stairs, [8000, 9000], [-1000, 9000], [-1000, -1000], [0, -1000], [0, 0]);
  const [westOut, ...spikesOut] = simplifyRegions([region(0, west), ...spikes], 1);
  assert.deepEqual(keys(westOut?.polygons[0]?.outer ?? []), keys(west));
  const moved = spikes.filter((spike, k) => !keys(spikesOut[k]?.polygons[0]?.outer ?? []).isSubsetOf(keys(spike.polygons[0]?.outer ?? [])));
  assert.deepEqual(moved, []);
});

test("vertices within the snapping distance of another region's edge are added to it in their order along it", () => {
  const corners = diagonal(30, 300);
  const beside = corners.slice(1).flatMap(([x, y], k): [number, number][] => {
    const [px, py] = corners[k] ?? [0, 0];
    const length = Math.hypot(x - px, y - py);
    const [nx, ny] = [(-(y - py) / length) * 0.9, ((x - px) / length) * 0.9];
    return [0.3, 0.7].map((t, side): [number, number] => [px + t * (x - px) + (side === 0 ? nx : -nx), py + t * (y - py) + (side === 0 ? ny : -ny)]);
  });
  const west = ring(...corners, [0, 9000], [0, 0]);
  const east = ring(...beside.toReversed(), [9000, 0], beside[beside.length - 1] ?? [0, 0]);
  const [[westOuter = []] = []] = outers(simplifyRegions([region(0, west), region(0, east)], 1));
  const origin = westOuter.findIndex((p) => p.join(" ") === at(0, 0).join(" "));
  const added = keys(ring(...beside));
  assert.deepEqual(
    [...westOuter.slice(origin), ...westOuter.slice(1, origin)].filter((p) => added.has(p.join(" "))),
    ring(...beside),
  );
});

test("the snapping distance counts as near, to vertices as to edges", () => {
  const step = 2 ** -20;
  const meters = step * METERS_PER_DEGREE;
  const square: Ring = [[0, 0], [2 ** -7, -(2 ** -8)], [2 ** -7, 2 ** -8], [0, 2 ** -7], [0, 0]];
  const triangle: Ring = [[-step, 0], [-(2 ** -6), -(2 ** -6)], [2 ** -7 + step, 0], [-step, 0]];
  const [[squareOuter = []] = [], [triangleOuter = []] = []] = outers(simplifyRegions([region(0, square), region(0, triangle)], meters));
  assert.ok(keys(squareOuter).has(`${2 ** -7 + step} 0`));
  assert.ok(keys(triangleOuter).has("0 0"));
  assert.equal(keys(triangleOuter).has(`${-step} 0`), false);
});

test("repeated vertices and zero-width spikes are dropped, so they do not split a border", () => {
  const west = ring([0, 0], [0, 0], [1000, 0], [1040, 1000], [1040, 1000], [1000, 2000], [1500, 2300], [1000, 2000], [0, 2000], [0, 0]);
  const east = ring([1000, 0], [2000, 0], [2000, 2000], [1000, 2000], [1040, 1000], [1000, 0]);
  const [[westOuter = []] = []] = outers(simplifyRegions([region(0, west), region(1000, east)], 1));
  assert.deepEqual(westOuter, ring([1000, 0], [1040, 1000], [1000, 2000], [0, 2000], [0, 0], [1000, 0]));
});

test("a region enclosed in another's hole shares its whole ring with that hole, wherever each starts", () => {
  const enclave = ring([1000, 1000], [1000, 2000], [2000, 2000], [2000, 1000], [1500, 1010], [1000, 1000]);
  const lake = ring([2000, 2000], [2000, 1000], [1500, 1010], [1000, 1000], [1000, 2000], [2000, 2000]);
  const [outside, inside] = simplifyRegions([region(5, ring([0, 0], [3000, 0], [3000, 3000], [0, 3000], [0, 0]), lake), region(50, enclave)], 1);
  const hole = outside?.polygons[0]?.holes[0];
  assert.deepEqual(hole, ring([2000, 2000], [2000, 1000], [1500, 1010], [1000, 1000], [1000, 2000], [2000, 2000]));
  assert.deepEqual(inside?.polygons[0]?.outer, hole);
});

test("a ring that snapping shrinks to one point comes back as that point, and a region keeps its other fields", () => {
  const [speck] = simplifyRegions([{ name: "speck", ...region(1, ring([0, 0], [0.5, 0], [0.5, 0.5], [0, 0])) }], 1);
  assert.equal(speck?.name, "speck");
  assert.deepEqual(speck.polygons, [{ outer: ring([0, 0]), holes: [] }]);
});
