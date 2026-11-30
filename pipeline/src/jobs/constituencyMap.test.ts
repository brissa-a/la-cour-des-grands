import assert from "node:assert/strict";
import { test } from "node:test";
import { constituencyCode } from "./address/codes.ts";
import { pointColumns } from "./constituencyMap.ts";

test("the published point gives its longitude and its latitude each in its own column", () => {
  assert.deepEqual(pointColumns({ constituency: constituencyCode("75-1"), point: [2.3372, 48.8627], polygons: [] }), { point_lon: 2.3372, point_lat: 48.8627 });
});
