import { dirname } from "node:path";
import { type Fields, parseDelimited } from "../core/delimited.ts";
import { fieldOf, isList, isRecord, list, parseJson } from "../core/json.ts";
import { isMissing, readText } from "./files.ts";
import { CATALOG_FILE, type CatalogEntry, type Column, type EntryShape, type SnapshotCatalog, parseCatalog } from "./catalog.ts";
import type { SnapshotPath } from "./paths.ts";

export const DEPUTY_FLOOR = 550;
export const MAX_DEPUTY_DROP_PERCENT = 2;
export const MAX_PHOTO_DROP_PERCENT = 5;
export const CONSTITUENCY_FLOOR = 550;
const LISTED = 5;

export type CountedFiles = { readonly deputies: SnapshotPath; readonly votes: SnapshotPath; readonly constituencies: SnapshotPath };

export type Snapshot = { readonly dir: string; readonly catalog: SnapshotCatalog };

export type Candidate = Snapshot & { readonly sizes: ReadonlyMap<SnapshotPath, number> };

export type Counts = { readonly deputies: number; readonly votes: number; readonly newVotes: number | null };

type Mismatch = "size" | "rows" | "header";

export type Refusal =
  | { readonly guard: "deputies-below-floor"; readonly candidate: number }
  | { readonly guard: "deputies-drop"; readonly current: number; readonly candidate: number }
  | { readonly guard: "votes-drop"; readonly current: number; readonly candidate: number }
  | { readonly guard: "constituencies-below-floor"; readonly candidate: number }
  | { readonly guard: "constituencies-drop"; readonly current: number; readonly candidate: number }
  | { readonly guard: "entry-missing"; readonly file: SnapshotPath }
  | { readonly guard: "column-missing"; readonly file: SnapshotPath; readonly column: string }
  | { readonly guard: "file-missing"; readonly file: SnapshotPath }
  | { readonly guard: "file-empty"; readonly file: SnapshotPath }
  | { readonly guard: "catalog-mismatch"; readonly file: SnapshotPath; readonly field: Mismatch; readonly catalog: string; readonly actual: string }
  | { readonly guard: "geometry-invalid"; readonly file: SnapshotPath; readonly features: readonly string[] }
  | { readonly guard: "photos-missing"; readonly file: SnapshotPath; readonly column: string; readonly photos: readonly string[] }
  | { readonly guard: "photos-drop"; readonly file: SnapshotPath; readonly column: string; readonly current: number; readonly candidate: number };

export type Moved = { readonly file: SnapshotPath; readonly into: readonly [SnapshotPath, ...SnapshotPath[]] };

export type Review = { readonly refusals: readonly Refusal[]; readonly moved: readonly Moved[] };

export const describeMoved = (moved: Moved): string => `${moved.file} left the catalog, all its columns are in ${moved.into.join(", ")}`;

export function describeRefusal(refusal: Refusal): string {
  switch (refusal.guard) {
    case "deputies-below-floor":
      return `${refusal.candidate} deputies, under the floor of ${DEPUTY_FLOOR}`;
    case "deputies-drop":
      return `${refusal.candidate} deputies against ${refusal.current} in the current version, a drop of more than ${MAX_DEPUTY_DROP_PERCENT} %`;
    case "votes-drop":
      return `${refusal.candidate} votes against ${refusal.current} in the current version`;
    case "constituencies-below-floor":
      return `${refusal.candidate} constituencies on the map, under the floor of ${CONSTITUENCY_FLOOR}`;
    case "constituencies-drop":
      return `${refusal.candidate} constituencies on the map against ${refusal.current} in the current version`;
    case "entry-missing":
      return `${refusal.file} is in the current catalog but not in the candidate's`;
    case "column-missing":
      return `${refusal.file} has lost its column ${refusal.column}`;
    case "file-missing":
      return `${refusal.file} is referenced by the catalog but missing`;
    case "file-empty":
      return `${refusal.file} is empty`;
    case "catalog-mismatch":
      return `${refusal.file}: the catalog says ${refusal.field} ${refusal.catalog}, the file has ${refusal.actual}`;
    case "geometry-invalid":
      return `${refusal.file}: ${refusal.features.length} features without a valid MultiPolygon (${refusal.features.slice(0, LISTED).join(", ")})`;
    case "photos-missing":
      return `${refusal.file}: ${refusal.photos.length} ${refusal.column} values point to no file of the snapshot (${refusal.photos.slice(0, LISTED).join(", ")})`;
    case "photos-drop":
      return `${refusal.file}: ${refusal.candidate} ${refusal.column} values against ${refusal.current} in the current version, a drop of more than ${MAX_PHOTO_DROP_PERCENT} %`;
  }
}

export const readSnapshotCatalog = async (dir: string): Promise<SnapshotCatalog> =>
  parseCatalog(await readText(`${dir}/${CATALOG_FILE}`));

const readRecords = async (dir: string, file: SnapshotPath): Promise<readonly Fields[]> => parseDelimited(await readText(`${dir}/${file}`), ",");

const readTextIfPresent = (snapshot: Snapshot, file: SnapshotPath): Promise<string | null> =>
  readText(`${snapshot.dir}/${file}`).catch((error: unknown) => {
    if (isMissing(error)) return null;
    throw error;
  });

const readRecordsIfPresent = async (snapshot: Snapshot, file: SnapshotPath): Promise<readonly Fields[] | null> => {
  const text = await readTextIfPresent(snapshot, file);
  return text === null ? null : parseDelimited(text, ",");
};

async function readIds(snapshot: Snapshot, file: SnapshotPath): Promise<Set<string>> {
  const records = await readRecordsIfPresent(snapshot, file);
  if (records === null) return new Set();
  return new Set(records.slice(1).map(([id]) => id));
}

async function generatedColumns(snapshot: Snapshot, file: SnapshotPath): Promise<string[]> {
  const [header = []] = parseDelimited(((await readTextIfPresent(snapshot, file)) ?? "").split("\n", 1)[0] ?? "", ",");
  return header.slice(1);
}

const rowsOf = (catalog: SnapshotCatalog, file: SnapshotPath): number => catalog.get(file)?.rows ?? 0;

export async function countsOf(candidate: Snapshot, current: Snapshot | null, counted: CountedFiles): Promise<Counts> {
  const deputies = rowsOf(candidate.catalog, counted.deputies);
  const votes = rowsOf(candidate.catalog, counted.votes);
  if (current === null) return { deputies, votes, newVotes: null };
  const known = await readIds(current, counted.votes);
  const ids = await readIds(candidate, counted.votes);
  return { deputies, votes, newVotes: [...ids].filter((id) => !known.has(id)).length };
}

function countRefusals(candidate: Snapshot, current: Snapshot | null, counted: CountedFiles): Refusal[] {
  const deputies = rowsOf(candidate.catalog, counted.deputies);
  const votes = rowsOf(candidate.catalog, counted.votes);
  const constituencies = rowsOf(candidate.catalog, counted.constituencies);
  const refusals: Refusal[] = deputies < DEPUTY_FLOOR ? [{ guard: "deputies-below-floor", candidate: deputies }] : [];
  if (constituencies < CONSTITUENCY_FLOOR) refusals.push({ guard: "constituencies-below-floor", candidate: constituencies });
  if (current === null) return refusals;
  const currentDeputies = rowsOf(current.catalog, counted.deputies);
  const currentVotes = rowsOf(current.catalog, counted.votes);
  const currentConstituencies = rowsOf(current.catalog, counted.constituencies);
  if (deputies * 100 < currentDeputies * (100 - MAX_DEPUTY_DROP_PERCENT))
    refusals.push({ guard: "deputies-drop", current: currentDeputies, candidate: deputies });
  if (votes < currentVotes) refusals.push({ guard: "votes-drop", current: currentVotes, candidate: votes });
  if (constituencies < currentConstituencies)
    refusals.push({ guard: "constituencies-drop", current: currentConstituencies, candidate: constituencies });
  return refusals;
}

type Holder = { readonly file: SnapshotPath; readonly columns: ReadonlySet<string> };

async function holdersOf(candidate: Snapshot, folder: string): Promise<Holder[]> {
  const siblings = [...candidate.catalog.values()].filter((e) => e.shape.kind === "generated-columns" && dirname(e.file) === folder);
  return Promise.all(siblings.map(async (e) => ({ file: e.file, columns: new Set(await generatedColumns(candidate, e.file)) })));
}

type Loss = { readonly kind: "checked"; readonly refusals: readonly Refusal[] } | { readonly kind: "moved"; readonly moved: Moved };

const checked = (refusals: readonly Refusal[]): Loss => ({ kind: "checked", refusals });

async function generatedLoss(candidate: Snapshot, current: Snapshot, file: SnapshotPath, kept: boolean): Promise<Loss> {
  const columns = await generatedColumns(current, file);
  const holders = await holdersOf(candidate, dirname(file));
  const unheld = columns.filter((column) => !holders.some((h) => h.columns.has(column)));
  if (kept) return checked(unheld.map((column): Refusal => ({ guard: "column-missing", file, column })));
  const [first, ...others] = holders.filter((h) => columns.some((column) => h.columns.has(column))).map((h) => h.file);
  return unheld.length > 0 || first === undefined ? checked([{ guard: "entry-missing", file }]) : { kind: "moved", moved: { file, into: [first, ...others] } };
}

async function lossOf(candidate: Snapshot, current: Snapshot, entry: CatalogEntry): Promise<Loss> {
  const kept = candidate.catalog.get(entry.file);
  switch (entry.shape.kind) {
    case "generated-columns":
      return generatedLoss(candidate, current, entry.file, kept !== undefined);
    case "csv":
    case "geojson": {
      if (kept === undefined) return checked([{ guard: "entry-missing", file: entry.file }]);
      const columns = kept.shape.kind === "generated-columns" ? new Set<string>() : new Set(kept.shape.columns.map((c) => c.name));
      return checked(entry.shape.columns.filter((c) => !columns.has(c.name)).map((c): Refusal => ({ guard: "column-missing", file: entry.file, column: c.name })));
    }
  }
}

async function lostEntries(candidate: Snapshot, current: Snapshot): Promise<Review> {
  const losses = await Promise.all([...current.catalog.values()].map((e) => lossOf(candidate, current, e)));
  return {
    refusals: losses.flatMap((l) => (l.kind === "checked" ? l.refusals : [])),
    moved: losses.flatMap((l) => (l.kind === "moved" ? [l.moved] : [])),
  };
}

const tableHeader = (key: string, columns: readonly Column[]): string => [key, ...columns.map((c) => c.name)].join(",");

type CsvShape = Exclude<EntryShape, { kind: "geojson" }>;

function headers(key: string, shape: CsvShape, header: Fields): { catalog: string; actual: string } {
  switch (shape.kind) {
    case "csv":
      return { catalog: tableHeader(key, shape.columns), actual: header.join(",") };
    case "generated-columns":
      return { catalog: `${key} and ${shape.count} columns`, actual: `${header[0]} and ${header.length - 1} columns` };
  }
}

async function csvRefusals(candidate: Candidate, entry: CatalogEntry, shape: CsvShape): Promise<Refusal[]> {
  const [header, ...rows] = await readRecords(candidate.dir, entry.file);
  if (header === undefined) return [];
  const refusals: Refusal[] = [];
  if (rows.length !== entry.rows)
    refusals.push({ guard: "catalog-mismatch", file: entry.file, field: "rows", catalog: String(entry.rows), actual: String(rows.length) });
  const { catalog, actual } = headers(entry.key, shape, header);
  if (catalog !== actual) refusals.push({ guard: "catalog-mismatch", file: entry.file, field: "header", catalog, actual });
  if (shape.kind === "generated-columns") return refusals;
  const files = new Set<string>(candidate.sizes.keys());
  for (const column of shape.columns.filter((c) => c.type === "image")) {
    const index = header.indexOf(column.name);
    const photos = rows.flatMap((r) => r.slice(index, index + 1)).filter((v) => v !== "" && !files.has(v));
    if (photos.length > 0) refusals.push({ guard: "photos-missing", file: entry.file, column: column.name, photos });
  }
  return refusals;
}

const isPosition = (value: unknown): boolean => {
  if (!isList(value) || value.length !== 2) return false;
  const [lon, lat] = value;
  return typeof lon === "number" && typeof lat === "number" && Math.abs(lon) <= 180 && Math.abs(lat) <= 90;
};

const isClosedRing = (value: unknown): boolean =>
  isList(value) && value.length >= 4 && value.every(isPosition) && String(value[0]) === String(value.at(-1));

const isListOf = (value: unknown, valid: (item: unknown) => boolean): boolean => isList(value) && value.length > 0 && value.every(valid);

const isMultiPolygon = (geometry: unknown): boolean =>
  fieldOf(geometry, "type") === "MultiPolygon" && isListOf(fieldOf(geometry, "coordinates"), (polygon) => isListOf(polygon, isClosedRing));

const propertyNames = (feature: unknown): string => {
  const properties = fieldOf(feature, "properties");
  return isRecord(properties) ? Object.keys(properties).join(",") : "";
};

async function geojsonRefusals(candidate: Candidate, entry: CatalogEntry, columns: readonly Column[]): Promise<Refusal[]> {
  const features = list(fieldOf(parseJson(await readText(`${candidate.dir}/${entry.file}`)), "features"), `${entry.file} features`);
  const refusals: Refusal[] =
    features.length === entry.rows
      ? []
      : [{ guard: "catalog-mismatch", file: entry.file, field: "rows", catalog: String(entry.rows), actual: String(features.length) }];
  const catalog = tableHeader(entry.key, columns);
  const odd = features.find((feature) => propertyNames(feature) !== catalog);
  if (odd !== undefined) refusals.push({ guard: "catalog-mismatch", file: entry.file, field: "header", catalog, actual: propertyNames(odd) });
  const invalid = features.flatMap((feature, i) => {
    if (isMultiPolygon(fieldOf(feature, "geometry"))) return [];
    const key = fieldOf(fieldOf(feature, "properties"), entry.key);
    return [typeof key === "string" ? key : `#${i + 1}`];
  });
  if (invalid.length > 0) refusals.push({ guard: "geometry-invalid", file: entry.file, features: invalid });
  return refusals;
}

async function entryRefusals(candidate: Candidate, entry: CatalogEntry): Promise<Refusal[]> {
  const missing = entry.references.filter((r) => !candidate.sizes.has(r)).map((file): Refusal => ({ guard: "file-missing", file }));
  const size = candidate.sizes.get(entry.file);
  if (size === undefined) return [{ guard: "file-missing", file: entry.file }, ...missing];
  if (size !== entry.size)
    return [{ guard: "catalog-mismatch", file: entry.file, field: "size", catalog: String(entry.size), actual: String(size) }, ...missing];
  const content = entry.shape.kind === "geojson" ? geojsonRefusals(candidate, entry, entry.shape.columns) : csvRefusals(candidate, entry, entry.shape);
  return [...(await content), ...missing];
}

async function filledValues(snapshot: Snapshot, file: SnapshotPath, column: string): Promise<number> {
  const records = await readRecordsIfPresent(snapshot, file);
  if (records === null) return 0;
  const [header, ...rows] = records;
  if (header === undefined) return 0;
  const index = header.indexOf(column);
  return rows.filter((r) => (r[index] ?? "") !== "").length;
}

async function photoDrops(candidate: Snapshot, current: Snapshot): Promise<Refusal[]> {
  const refusals: Refusal[] = [];
  for (const entry of candidate.catalog.values()) {
    const before = current.catalog.get(entry.file);
    if (entry.shape.kind !== "csv" || before?.shape.kind !== "csv") continue;
    const kept = new Set(before.shape.columns.filter((c) => c.type === "image").map((c) => c.name));
    for (const column of entry.shape.columns.filter((c) => c.type === "image" && kept.has(c.name))) {
      const was = await filledValues(current, entry.file, column.name);
      const now = await filledValues(candidate, entry.file, column.name);
      if (now * 100 < was * (100 - MAX_PHOTO_DROP_PERCENT))
        refusals.push({ guard: "photos-drop", file: entry.file, column: column.name, current: was, candidate: now });
    }
  }
  return refusals;
}

export async function reviewOf(candidate: Candidate, current: Snapshot | null, counted: CountedFiles): Promise<Review> {
  const empty = [...candidate.sizes].flatMap(([file, size]): Refusal[] => (size === 0 ? [{ guard: "file-empty", file }] : []));
  const coherence = (await Promise.all([...candidate.catalog.values()].map((e) => entryRefusals(candidate, e)))).flat();
  const lost = current === null ? { refusals: [], moved: [] } : await lostEntries(candidate, current);
  const drops = current === null ? [] : await photoDrops(candidate, current);
  return { refusals: [...countRefusals(candidate, current, counted), ...lost.refusals, ...drops, ...empty, ...coherence], moved: lost.moved };
}
