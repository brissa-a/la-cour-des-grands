import { createHash } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { type Http, bytesOf, fetchBody } from "./http.ts";

export type Pinned = { readonly name: string; readonly url: string; readonly sha256: string };

export type Refreshed = { readonly name: string; readonly url: string; readonly maxAgeHours: number };

export async function pinnedFile(pinned: Pinned, dir: string, http: Http): Promise<string> {
  const path = `${dir}/${pinned.name}`;
  if (existsSync(path)) return path;
  await mkdir(dir, { recursive: true });
  const partial = `${path}.partial`;
  const actual = await fetchBody(
    pinned.url,
    async (chunks) => {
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
    },
    http,
  );
  if (actual !== pinned.sha256) throw new Error(`${pinned.name}: sha256 ${actual}, expected ${pinned.sha256}`);
  await rename(partial, path);
  return path;
}

export async function refreshedBytes(source: Refreshed, dir: string, http: Http): Promise<Uint8Array> {
  const path = `${dir}/${source.name}`;
  if (existsSync(path) && http.clock.now() - (await stat(path)).mtimeMs < source.maxAgeHours * 3600_000) return new Uint8Array(await readFile(path));
  const bytes = await fetchBody(source.url, bytesOf, http);
  await mkdir(dir, { recursive: true });
  await writeFile(path, bytes);
  return bytes;
}
