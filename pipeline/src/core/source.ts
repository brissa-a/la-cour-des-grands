import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { bytesOf, fetchBody } from "./http.ts";
import { type Job, job } from "./job.ts";
import { liveHttp } from "./liveHttp.ts";

export const SOURCES_DIR = "cache/sources";

export function source(definition: { name: string; url: string; maxAgeHours: number }): Job<Uint8Array> {
  const path = `${SOURCES_DIR}/${definition.name}`;
  return job({
    name: `source ${definition.name}`,
    dependencies: {},
    async run() {
      const age = await stat(path).then(
        (s) => Date.now() - s.mtimeMs,
        () => Infinity,
      );
      if (age < definition.maxAgeHours * 3600_000) return new Uint8Array(await readFile(path));
      const bytes = await fetchBody(definition.url, bytesOf, liveHttp);
      await mkdir(SOURCES_DIR, { recursive: true });
      await writeFile(path, bytes);
      return bytes;
    },
  });
}
