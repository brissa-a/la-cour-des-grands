import { gzipSync } from "node:zlib";
import { type Features, type PublishedFile, type Row, checkValues, describe, featureColumns, writeOutput } from "./csv.ts";
import type { Entity } from "./entity.ts";
import { type Polygon, orientRing } from "./geometry.ts";
import { type Dependencies, type Job, type Results, job, resolve } from "./job.ts";

const rfc7946Coordinates = (polygons: readonly Polygon[]) =>
  polygons.map((p) => [orientRing(p.outer, true), ...p.holes.map((h) => orientRing(h, false))]);

export type GeojsonFile<R, D extends Dependencies, F extends Features> = {
  entity: Entity<R>;
  file: string;
  dependencies: D;
  features: F;
  properties: (item: R, results: Results<D>) => Row<F>;
  geometry: (item: R) => readonly Polygon[];
  gzipBudget?: number;
};

export const geojsonFile = <R, const D extends Dependencies, const F extends Features>(definition: GeojsonFile<R, D, F>): GeojsonFile<R, D, F> =>
  definition;

export type RenderedFile = { readonly published: PublishedFile; readonly content: Uint8Array };

export async function renderGeojson<R, D extends Dependencies, F extends Features>(
  definition: GeojsonFile<R, D, F>,
  items: readonly R[],
  results: Results<D>,
): Promise<RenderedFile> {
  const { entity } = definition;
  const path = `${entity.folder}/${definition.file}`;
  const features = featureColumns(definition.features);
  const columns = features.map((f) => f.column);
  const properties = items.map((item) => definition.properties(item, results));
  await checkValues(
    path,
    features,
    properties.map((p) => columns.map((c) => p[c])),
  );
  const lines = items.map((item, i) =>
    JSON.stringify({
      type: "Feature",
      properties: { [entity.key]: entity.id(item), ...properties[i] },
      geometry: { type: "MultiPolygon", coordinates: rfc7946Coordinates(definition.geometry(item)) },
    }),
  );
  const content = new TextEncoder().encode(`{"type":"FeatureCollection","features":[\n${lines.join(",\n")}\n]}\n`);
  const gzipSize = gzipSync(content).length;
  if (definition.gzipBudget !== undefined && gzipSize > definition.gzipBudget) {
    throw new Error(`${path} exceeds its budget: ${gzipSize} > ${definition.gzipBudget} gzipped bytes`);
  }
  return {
    content,
    published: {
      file: path,
      entity: entity.name,
      key: entity.key,
      rows: items.length,
      size: content.length,
      gzipSize,
      features: features.map((f) => ({ ...describe(f), column: f.column })),
      geometry: "MultiPolygon",
    },
  };
}

export function geojson<R, const D extends Dependencies, const F extends Features>(definition: GeojsonFile<R, D, F>): Job<PublishedFile> {
  return job({
    name: `${definition.entity.folder}/${definition.file}`,
    dependencies: { items: definition.entity.rows },
    async run({ items }) {
      const { published, content } = await renderGeojson(definition, items, await resolve(definition.dependencies));
      await writeOutput(published.file, content);
      return published;
    },
  });
}
