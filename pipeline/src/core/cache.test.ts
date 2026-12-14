import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { after, test } from "node:test";
import { type Pinned, type Refreshed, pinnedFile, refreshedBytes } from "./cache.ts";
import { NOW, breaksAfter, serves, server } from "./http.fixture.ts";

const created: string[] = [];
after(() => Promise.all(created.map((dir) => rm(dir, { recursive: true }))));

async function cacheDir(): Promise<string> {
  const root = await mkdtemp(`${tmpdir()}/lcdg-cache-`);
  created.push(root);
  return `${root}/cache/files`;
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

const pinned: Pinned = { name: "table-adresses-reu.csv", url: "https://www.data.gouv.fr/r/reu.csv", sha256: sha256("file") };

const scrutins: Refreshed = { name: "scrutins.zip", url: "https://data.assemblee-nationale.fr/Scrutins.json.zip", maxAgeHours: 12 };

async function cachedSince(dir: string, name: string, content: string, ageMs: number): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/${name}`, content);
  await utimes(`${dir}/${name}`, new Date(NOW), new Date(NOW - ageMs));
}

test("a pinned download starts its partial file over after a cut or an earlier run, and only the complete file lands in the cache", async () => {
  const dir = await cacheDir();
  await cachedSince(dir, `${pinned.name}.partial`, "left by an earlier run", 0);
  const { http, urls } = server(breaksAfter("fi", "cut"), serves("fi", "le"));
  const path = await pinnedFile(pinned, dir, http);
  assert.equal(path, `${dir}/${pinned.name}`);
  assert.deepEqual([await readFile(path, "utf8"), await readdir(dir), urls], ["file", [pinned.name], [pinned.url, pinned.url]]);
});

test("a pinned download whose sha256 differs fails and leaves nothing under the cached name", async () => {
  const dir = await cacheDir();
  const { http } = server(serves("other"));
  await assert.rejects(pinnedFile(pinned, dir, http), { message: `${pinned.name}: sha256 ${sha256("other")}, expected ${pinned.sha256}` });
  assert.equal(existsSync(`${dir}/${pinned.name}`), false);
});

test("a pinned file already in the cache is not downloaded again", async () => {
  const dir = await cacheDir();
  await cachedSince(dir, pinned.name, "kept", 0);
  const { http, urls } = server();
  assert.equal(await pinnedFile(pinned, dir, http), `${dir}/${pinned.name}`);
  assert.deepEqual([await readFile(`${dir}/${pinned.name}`, "utf8"), urls], ["kept", []]);
});

test("a source exactly maxAgeHours old is downloaded again, through a cut, and the cache then holds the complete body", async () => {
  const dir = await cacheDir();
  await cachedSince(dir, scrutins.name, "old", 12 * 3600_000);
  const { http, urls } = server(breaksAfter("fi", "cut"), serves("fi", "le"));
  const bytes = await refreshedBytes(scrutins, dir, http);
  assert.deepEqual([new TextDecoder().decode(bytes), await readFile(`${dir}/${scrutins.name}`, "utf8"), urls.length], ["file", "file", 2]);
});

test("a source younger than maxAgeHours is read from the cache without any request", async () => {
  const dir = await cacheDir();
  await cachedSince(dir, scrutins.name, "recent", 12 * 3600_000 - 1000);
  const { http, urls } = server();
  assert.deepEqual([new TextDecoder().decode(await refreshedBytes(scrutins, dir, http)), urls], ["recent", []]);
});

test("a source missing from the cache is downloaded into a directory created for it", async () => {
  const dir = await cacheDir();
  const { http } = server(serves("file"));
  assert.equal(new TextDecoder().decode(await refreshedBytes(scrutins, dir, http)), "file");
  assert.equal(await readFile(`${dir}/${scrutins.name}`, "utf8"), "file");
});
