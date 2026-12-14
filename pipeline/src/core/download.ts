import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { access, mkdir, rename } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { fetchBody } from "./http.ts";
import { type Job, job } from "./job.ts";
import { liveHttp } from "./liveHttp.ts";

export function download(definition: { name: string; url: string; sha256: string }): Job<string> {
  const path = `cache/downloads/${definition.name}`;
  return job({
    name: `download ${definition.name}`,
    dependencies: {},
    async run() {
      const present = await access(path).then(
        () => true,
        () => false,
      );
      if (present) return path;
      await mkdir("cache/downloads", { recursive: true });
      const partial = `${path}.partial`;
      const actual = await fetchBody(definition.url, async (chunks) => {
        const hash = createHash("sha256");
        await pipeline(
          chunks,
          async function* (hashed: AsyncIterable<Uint8Array>) {
            for await (const chunk of hashed) {
              hash.update(chunk);
              yield chunk;
            }
          },
          createWriteStream(partial),
        );
        return hash.digest("hex");
      }, liveHttp);
      if (actual !== definition.sha256) throw new Error(`${definition.name}: sha256 ${actual}, expected ${definition.sha256}`);
      await rename(partial, path);
      return path;
    },
  });
}
