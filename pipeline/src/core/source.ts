import { type Refreshed, refreshedBytes } from "./cache.ts";
import { type Job, job } from "./job.ts";
import { liveHttp } from "./liveHttp.ts";

export const SOURCES_DIR = "cache/sources";

export function source(definition: Refreshed): Job<Uint8Array> {
  return job({
    name: `source ${definition.name}`,
    dependencies: {},
    run: () => refreshedBytes(definition, SOURCES_DIR, liveHttp),
  });
}
