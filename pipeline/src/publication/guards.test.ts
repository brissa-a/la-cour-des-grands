import assert from "node:assert/strict";
import { mkdir, stat, unlink } from "node:fs/promises";
import { test } from "node:test";
import { filesUnder } from "./files.ts";
import { type Candidate, type CountedFiles, type Refusal, type Snapshot, countsOf, describeMoved, describeRefusal, readSnapshotCatalog, reviewOf } from "./guards.ts";
import { snapshotPath } from "./paths.ts";
import {
  COUNTED,
  type CatalogJson,
  type Contents,
  type Edited,
  type Positions,
  constituencyFeature,
  constituencyMap,
  square,
  standard,
  temporaryDir,
  withPositions,
  writeSnapshot,
} from "./snapshots.fixture.ts";

async function candidate(contents: Contents, edit?: (catalog: CatalogJson) => void): Promise<Candidate> {
  const dir = await temporaryDir();
  await writeSnapshot(dir, contents, edit);
  const sizes = new Map(await Promise.all((await filesUnder(dir)).map(async (f) => [snapshotPath(f), (await stat(`${dir}/${f}`)).size] as const)));
  return { dir, sizes, catalog: await readSnapshotCatalog(dir) };
}

const current = async (contents: Contents, edit?: (catalog: CatalogJson) => void): Promise<Snapshot> => candidate(contents, edit);

const refusalsOf = async (next: Candidate, published: Snapshot | null, counted: CountedFiles): Promise<readonly Refusal[]> =>
  (await reviewOf(next, published, counted)).refusals;

const guards = (refusals: readonly Refusal[]) => refusals.map((r) => r.guard);

const entry = (catalog: CatalogJson, file: string): Record<string, unknown> => {
  const found = catalog.files.find((f) => f.file === file);
  if (found === undefined) throw new Error(`no ${file} in the fixture`);
  return found;
};

test("a coherent candidate is accepted, with or without a current version", async () => {
  assert.deepEqual(await refusalsOf(await candidate(standard()), null, COUNTED), []);
  assert.deepEqual(await refusalsOf(await candidate(standard({ votes: ["V1", "V2", "V3", "V4"] })), await current(standard()), COUNTED), []);
});

test("fewer than 550 deputies is refused even without a current version", async () => {
  assert.deepEqual(await refusalsOf(await candidate(standard({ deputies: 550 })), null, COUNTED), []);
  assert.deepEqual(await refusalsOf(await candidate(standard({ deputies: 549 })), null, COUNTED), [{ guard: "deputies-below-floor", candidate: 549 }]);
});

test("losing more than 2 % of the current deputies is refused", async () => {
  const published = await current(standard({ deputies: 1000 }));
  assert.deepEqual(await refusalsOf(await candidate(standard({ deputies: 980 })), published, COUNTED), []);
  assert.deepEqual(await refusalsOf(await candidate(standard({ deputies: 979 })), published, COUNTED), [{ guard: "deputies-drop", current: 1000, candidate: 979 }]);
});

test("losing a vote is refused", async () => {
  const published = await current(standard({ votes: ["V1", "V2", "V3"] }));
  assert.deepEqual(await refusalsOf(await candidate(standard({ votes: ["V1", "V2", "V4"] })), published, COUNTED), []);
  assert.deepEqual(await refusalsOf(await candidate(standard({ votes: ["V1", "V2"] })), published, COUNTED), [{ guard: "votes-drop", current: 3, candidate: 2 }]);
});

test("an entry or a column of the current catalog missing from the candidate's is refused", async () => {
  const contents = standard();
  const withLinks: Contents = {
    ...contents,
    tables: [...contents.tables, { file: "deputies/links.csv", key: "deputy_id", columns: [{ name: "url", type: "link" }], rows: [["PA1", "u"]] }],
  };
  const published = await current(withLinks);
  assert.deepEqual(guards(await refusalsOf(await candidate(contents), published, COUNTED)), ["entry-missing"]);
  const [deputies, votes] = contents.tables;
  if (deputies === undefined || votes === undefined) throw new Error("standard fixture changed");
  const lostCivility: Contents = {
    ...withLinks,
    tables: [{ ...deputies, columns: deputies.columns.slice(0, 1), rows: deputies.rows.map((r) => r.slice(0, 2)) }, ...withLinks.tables.slice(1)],
  };
  assert.deepEqual(await refusalsOf(await candidate(lostCivility), published, COUNTED), [
    { guard: "column-missing", file: "deputies/init.csv", column: "civility" },
  ]);
});

test("an empty file is refused", async () => {
  const contents = standard();
  const refusals = await refusalsOf(await candidate({ ...contents, files: { ...contents.files, "deputies/values/civility.csv": "" } }), null, COUNTED);
  assert.deepEqual(refusals, [{ guard: "file-empty", file: "deputies/values/civility.csv" }]);
});

test("an empty file the catalog says is empty is refused as empty, and counts as a file without photos", async () => {
  const contents = standard();
  const emptied = (file: string) =>
    candidate({ ...contents, files: { ...contents.files, [file]: "" } }, (c) => {
      entry(c, file).size = 0;
    });
  assert.deepEqual(await refusalsOf(await emptied("votes/votes.csv"), null, COUNTED), [{ guard: "file-empty", file: "votes/votes.csv" }]);
  assert.deepEqual(await refusalsOf(await emptied("deputies/init.csv"), await current(contents), COUNTED), [
    { guard: "photos-drop", file: "deputies/init.csv", column: "photo", current: 3, candidate: 0 },
    { guard: "file-empty", file: "deputies/init.csv" },
  ]);
});

test("a catalog whose size, row count or header disagrees with the file is refused", async () => {
  const size = await refusalsOf(
    await candidate(standard(), (c) => {
      entry(c, "votes/votes.csv").size = 1;
    }),
    null,
    COUNTED,
  );
  assert.deepEqual(size, [{ guard: "catalog-mismatch", file: "votes/votes.csv", field: "size", catalog: "1", actual: "47" }]);

  const rows = await refusalsOf(
    await candidate(standard(), (c) => {
      entry(c, "votes/votes.csv").rows = 4;
    }),
    null,
    COUNTED,
  );
  assert.deepEqual(rows, [{ guard: "catalog-mismatch", file: "votes/votes.csv", field: "rows", catalog: "4", actual: "3" }]);

  const header = await refusalsOf(
    await candidate(standard(), (c) => {
      entry(c, "votes/votes.csv").features = [{ title: "t", type: "text", column: "name" }];
    }),
    null,
    COUNTED,
  );
  assert.deepEqual(header, [{ guard: "catalog-mismatch", file: "votes/votes.csv", field: "header", catalog: "vote_id,name", actual: "vote_id,title" }]);
});

test("a generated-columns file must have its key and as many columns as the catalog counts", async () => {
  const contents = standard();
  const generated = (count: number) => (c: CatalogJson) => {
    const votes = entry(c, "votes/votes.csv");
    delete votes.features;
    votes.columnsOf = { entity: "vote", count, feature: { title: "Position", type: "category", values: "deputies/values/civility.csv" } };
  };
  assert.deepEqual(await refusalsOf(await candidate(contents, generated(1)), null, COUNTED), []);
  assert.deepEqual(await refusalsOf(await candidate(contents, generated(2)), null, COUNTED), [
    { guard: "catalog-mismatch", file: "votes/votes.csv", field: "header", catalog: "vote_id and 2 columns", actual: "vote_id and 1 columns" },
  ]);
});

test("a GeoJSON file must hold as many features as the catalog counts rows", async () => {
  const refusals = await refusalsOf(
    await candidate(standard(), (c) => {
      entry(c, "constituencies/map.geojson").rows = 559;
    }),
    null,
    COUNTED,
  );
  assert.deepEqual(refusals, [{ guard: "catalog-mismatch", file: "constituencies/map.geojson", field: "rows", catalog: "559", actual: "558" }]);
});

test("a GeoJSON file that holds no list of features stops the guards, naming the file", async () => {
  const contents = standard();
  const collection = '{"type":"FeatureCollection"}\n';
  const broken = await candidate({ ...contents, files: { ...contents.files, "constituencies/map.geojson": collection } }, (c) => {
    entry(c, "constituencies/map.geojson").size = collection.length;
  });
  await assert.rejects(refusalsOf(broken, null, COUNTED), { message: "constituencies/map.geojson features is not a list" });
});

const withMap = (features: readonly unknown[]): Contents => ({ ...standard(), maps: [constituencyMap(features)] });

const valid = Array.from({ length: 557 }, (_, i) => constituencyFeature(`02-${i + 1}`));

test("each GeoJSON feature must carry the key and the catalog's columns as its properties, in their order, and is named by its rank when it has no key", async () => {
  const feature = constituencyFeature("01-1");
  const reordered = { ...feature, properties: { constituency: "01-1", point_lat: 48.05, point_lon: 2.05 } };
  assert.deepEqual(await refusalsOf(await candidate(withMap([...valid, reordered])), null, COUNTED), [
    {
      guard: "catalog-mismatch",
      file: "constituencies/map.geojson",
      field: "header",
      catalog: "constituency,point_lon,point_lat",
      actual: "constituency,point_lat,point_lon",
    },
  ]);
  const bare = { type: "Feature" };
  assert.deepEqual(await refusalsOf(await candidate(withMap([...valid, bare])), null, COUNTED), [
    { guard: "catalog-mismatch", file: "constituencies/map.geojson", field: "header", catalog: "constituency,point_lon,point_lat", actual: "" },
    { guard: "geometry-invalid", file: "constituencies/map.geojson", features: ["#558"] },
  ]);
});

test("a GeoJSON feature whose geometry is not a MultiPolygon of closed rings of at least four longitude, latitude positions is refused", async () => {
  const [ring = []] = square(2, 48);
  const [first = [], second = [], third = []] = ring;
  const broken: [string, unknown][] = [
    ["empty", []],
    ["empty polygon", [[]]],
    ["not a list", [{}]],
    ["open", [[ring.slice(0, -1).concat([[2.01, 48]])]]],
    ["three positions", [[[first, second, first]]]],
    ["a broken hole", [[ring, [first, second, first]]]],
    ["a broken second polygon", [square(2, 48), [[]]]],
    ["three numbers", [[[...ring.slice(0, -1).map((p) => [...p, 0]), [...first, 0]]]]],
    ["one number", [[[[2], [2.1], [2.05], [2]]]]],
    ["a text", [[[["2", 48], second, third, ["2", 48]]]]],
    ["east of 180", [[[[180.1, 48], second, third, [180.1, 48]]]]],
    ["north of 90", [[[[2, 90.1], second, third, [2, 90.1]]]]],
    ["a list as latitude", [[[[2, [48]], second, third, [2, [48]]]]]],
  ];
  for (const [what, coordinates] of broken) {
    const refusals = await refusalsOf(await candidate(withMap([...valid, constituencyFeature("01-1", coordinates)])), null, COUNTED);
    assert.deepEqual(refusals, [{ guard: "geometry-invalid", file: "constituencies/map.geojson", features: ["01-1"] }], what);
  }
  const polygon = { ...constituencyFeature("01-1"), geometry: { type: "Polygon", coordinates: [square(2, 48)] } };
  assert.deepEqual(guards(await refusalsOf(await candidate(withMap([...valid, polygon])), null, COUNTED)), ["geometry-invalid"]);
  const edges = [
    [-180, -90],
    [180, -90],
    [180, 90],
    [-180, -90],
  ];
  const twoPolygons = [square(2, 48), [ring, edges]];
  assert.deepEqual(await refusalsOf(await candidate(withMap([...valid, constituencyFeature("01-1", twoPolygons)])), null, COUNTED), []);
});

test("a map with fewer than 550 constituencies is refused even without a current version, and losing one of the current map is refused", async () => {
  assert.deepEqual(await refusalsOf(await candidate(standard({ constituencies: 550 })), null, COUNTED), []);
  assert.deepEqual(await refusalsOf(await candidate(standard({ constituencies: 549 })), null, COUNTED), [
    { guard: "constituencies-below-floor", candidate: 549 },
  ]);
  const contents = standard();
  assert.deepEqual(await refusalsOf(await candidate({ ...contents, maps: [] }), null, COUNTED), [{ guard: "constituencies-below-floor", candidate: 0 }]);
  const published = await current(standard({ constituencies: 558 }));
  assert.deepEqual(await refusalsOf(await candidate(standard({ constituencies: 558 })), published, COUNTED), []);
  assert.deepEqual(await refusalsOf(await candidate(standard({ constituencies: 557 })), published, COUNTED), [
    { guard: "constituencies-drop", current: 558, candidate: 557 },
  ]);
  assert.deepEqual(await refusalsOf(await candidate(standard({ constituencies: 559 })), await current({ ...contents, maps: [] }), COUNTED), []);
});

test("a file the catalog references but the snapshot lacks is refused", async () => {
  const contents = standard();
  const withoutValues = { ...contents, files: Object.fromEntries(Object.entries(contents.files).filter(([f]) => !f.startsWith("deputies/values/"))) };
  assert.deepEqual(await refusalsOf(await candidate(withoutValues), null, COUNTED), [{ guard: "file-missing", file: "deputies/values/civility.csv" }]);
});

test("a photo value that is missing from the snapshot or is not a path inside it is refused", async () => {
  const contents = standard({ photos: 3 });
  const [deputies, ...others] = contents.tables;
  if (deputies === undefined) throw new Error("standard fixture changed");
  const absolute = "https://raw.githubusercontent.com/brissa-a/lcdg-nobg/main/v2/PA1.webp";
  const rows = deputies.rows.map((r, i) => (i === 0 ? [r[0] ?? "", absolute, "M."] : i === 1 ? [r[0] ?? "", "photos/PA999.webp", "M."] : r));
  const refusals = await refusalsOf(await candidate({ ...contents, tables: [{ ...deputies, rows }, ...others] }), null, COUNTED);
  assert.deepEqual(refusals, [{ guard: "photos-missing", file: "deputies/init.csv", column: "photo", photos: [absolute, "photos/PA999.webp"] }]);
});

test("losing more than 5 % of the current photos is refused; a photo column or a file the current version lacks, or a column that is no longer a photo, is not compared", async () => {
  const published = await current(standard({ photos: 100 }));
  assert.deepEqual(await refusalsOf(await candidate(standard({ photos: 95 })), published, COUNTED), []);
  assert.deepEqual(await refusalsOf(await candidate(standard({ photos: 94 })), published, COUNTED), [
    { guard: "photos-drop", file: "deputies/init.csv", column: "photo", current: 100, candidate: 94 },
  ]);
  assert.deepEqual(guards(await refusalsOf(await candidate(standard({ photos: 0 })), published, COUNTED)), ["photos-drop"]);
  const lost = await candidate(standard({ photos: 100 }));
  await unlink(`${lost.dir}/deputies/init.csv`);
  const withoutDeputies = { ...lost, sizes: new Map([...lost.sizes].filter(([file]) => file !== "deputies/init.csv")) };
  assert.deepEqual(
    (await refusalsOf(withoutDeputies, published, COUNTED)).filter((r) => r.guard === "photos-drop"),
    [{ guard: "photos-drop", file: "deputies/init.csv", column: "photo", current: 100, candidate: 0 }],
  );
  const contents = standard({ photos: 100 });
  const photoAsText = { ...contents, tables: contents.tables.map((t) => ({ ...t, columns: t.columns.map((c) => (c.name === "photo" ? { ...c, type: "text" } : c)) })) };
  assert.deepEqual(await refusalsOf(await candidate(standard({ photos: 0 })), await current(photoAsText), COUNTED), []);
  const emptiedText = { ...photoAsText, tables: photoAsText.tables.map((t) => (t.file === "deputies/init.csv" ? { ...t, rows: t.rows.map((r) => [r[0] ?? "", "", "M."]) } : t)) };
  assert.deepEqual(await refusalsOf(await candidate(emptiedText), published, COUNTED), []);
  const withLinks: Contents = {
    ...contents,
    tables: [...contents.tables, { file: "deputies/links.csv", key: "deputy_id", columns: [{ name: "url", type: "image" }], rows: [["PA1", ""]] }],
  };
  assert.deepEqual(await refusalsOf(await candidate(withLinks), await current(contents), COUNTED), []);
});

test("a row cut short before its photo cell counts as a deputy without photo", async () => {
  const contents = standard({ photos: 100 });
  const [deputies, ...others] = contents.tables;
  if (deputies === undefined) throw new Error("standard fixture changed");
  const cut = { ...deputies, rows: deputies.rows.map((r, i) => (i < 10 ? r.slice(0, 1) : r)) };
  const refusals = await refusalsOf(await candidate({ ...contents, tables: [cut, ...others] }), await current(contents), COUNTED);
  assert.deepEqual(refusals, [{ guard: "photos-drop", file: "deputies/init.csv", column: "photo", current: 100, candidate: 90 }]);
});

const unreadable = async (snapshot: Snapshot, file: string): Promise<Snapshot> => {
  await unlink(`${snapshot.dir}/${file}`);
  await mkdir(`${snapshot.dir}/${file}`);
  return snapshot;
};

test("a file of the current version that is there but cannot be read stops the guards instead of passing for absent", async () => {
  const next = await candidate(standard());
  await assert.rejects(countsOf(next, await unreadable(await current(standard()), "votes/votes.csv"), COUNTED), { code: "EISDIR" });
  await assert.rejects(refusalsOf(next, await unreadable(await current(standard()), "deputies/init.csv"), COUNTED), { code: "EISDIR" });
});

test("the counts give the candidate's deputies and votes, and the votes absent from the current version", async () => {
  const published = await current(standard({ deputies: 600, votes: ["V1", "V2"] }));
  const next = await candidate(standard({ deputies: 601, votes: ["V1", "V2", "V3", "V4"] }));
  assert.deepEqual(await countsOf(next, published, COUNTED), { deputies: 601, votes: 4, newVotes: 2 });
  assert.deepEqual(await countsOf(next, null, COUNTED), { deputies: 601, votes: 4, newVotes: null });
});

test("each refusal is described with the file and the figures that locate the fault", () => {
  const file = snapshotPath("deputies/init.csv");
  const described: [Refusal, readonly string[]][] = [
    [{ guard: "deputies-below-floor", candidate: 549 }, ["549", "550"]],
    [{ guard: "deputies-drop", current: 1000, candidate: 979 }, ["979", "1000", "2 %"]],
    [{ guard: "votes-drop", current: 3, candidate: 2 }, ["2 votes", "3"]],
    [{ guard: "constituencies-below-floor", candidate: 549 }, ["549 constituencies", "550"]],
    [{ guard: "constituencies-drop", current: 558, candidate: 557 }, ["557 constituencies", "558"]],
    [{ guard: "geometry-invalid", file, features: ["a", "b", "c", "d", "e", "f"] }, [file, "6 features", "(a, b, c, d, e)"]],
    [{ guard: "entry-missing", file }, [file, "current catalog"]],
    [{ guard: "column-missing", file, column: "civility" }, [file, "civility"]],
    [{ guard: "file-missing", file }, [file, "missing"]],
    [{ guard: "file-empty", file }, [file, "empty"]],
    [{ guard: "catalog-mismatch", file, field: "rows", catalog: "4", actual: "3" }, [file, "rows 4", "has 3"]],
    [{ guard: "photos-missing", file, column: "photo", photos: ["p1", "p2", "p3", "p4", "p5", "p6"] }, [file, "6 photo values", "(p1, p2, p3, p4, p5)"]],
    [{ guard: "photos-drop", file, column: "photo", current: 100, candidate: 94 }, [file, "94 photo values", "100", "5 %"]],
  ];
  for (const [refusal, figures] of described) for (const figure of figures) assert.ok(describeRefusal(refusal).includes(figure), `${refusal.guard}: ${figure}`);
});

test("a candidate without the deputies file counts no deputy and is refused", async () => {
  const contents = standard();
  const withoutDeputies = { ...contents, tables: contents.tables.filter((t) => t.file !== "deputies/init.csv") };
  assert.deepEqual(await refusalsOf(await candidate(withoutDeputies), null, COUNTED), [{ guard: "deputies-below-floor", candidate: 0 }]);
});

test("every vote is new when the current version has no votes file", async () => {
  const contents = standard();
  const published = await current({ ...contents, tables: contents.tables.filter((t) => t.file !== "votes/votes.csv") });
  assert.deepEqual(await countsOf(await candidate(standard()), published, COUNTED), { deputies: 600, votes: 3, newVotes: 3 });
});

test("a current file that exists but cannot be read stops the guards instead of counting as empty", async () => {
  const published = await current(standard());
  await unlink(`${published.dir}/votes/votes.csv`);
  await mkdir(`${published.dir}/votes/votes.csv`);
  await assert.rejects(countsOf(await candidate(standard()), published, COUNTED), { code: "EISDIR" });
});

test("a generated-columns entry that keeps its columns is accepted, a table that becomes one loses its columns", async () => {
  const generated = (file: string) => (c: CatalogJson) => {
    const votes = entry(c, file);
    delete votes.features;
    votes.columnsOf = { entity: "vote", count: 1, feature: { title: "Position", type: "category", values: "deputies/values/civility.csv" } };
  };
  const published = await current(standard(), generated("votes/votes.csv"));
  assert.deepEqual(await refusalsOf(await candidate(standard(), generated("votes/votes.csv")), published, COUNTED), []);
  assert.deepEqual(await refusalsOf(await candidate(standard(), generated("votes/votes.csv")), await current(standard()), COUNTED), [
    { guard: "column-missing", file: "votes/votes.csv", column: "title" },
  ]);
});

test("a catalog entry whose file is not in the snapshot is refused", async () => {
  const refusals = await refusalsOf(
    await candidate(standard(), (c) => {
      c.files.push({ ...entry(c, "votes/votes.csv"), file: "votes/lost.csv" });
    }),
    null,
    COUNTED,
  );
  assert.deepEqual(refusals, [{ guard: "file-missing", file: "votes/lost.csv" }]);
});

const positions = (files: Positions, contents: Contents = standard()): Edited => withPositions(contents, files);

async function reviewOfPositions(published: Edited, next: Edited) {
  return reviewOf(await candidate(next.contents, next.edit), await current(published.contents, published.edit), COUNTED);
}

const OLD_TITLE = "deputies/votes/projet-de-loi-relatif-a-l-ancien-titre.csv";
const NEW_TITLE = "deputies/votes/projet-de-loi-relatif-au-nouveau-titre.csv";
const OTHER = "deputies/votes/other.csv";

test("a positions file renamed with all its votes is accepted, and named with the file that now holds them", async () => {
  const published = positions({ [OLD_TITLE]: ["V1", "V2"], [OTHER]: ["V3"] });
  const review = await reviewOfPositions(published, positions({ [OTHER]: ["V3"], [NEW_TITLE]: ["V2", "V1"] }));
  assert.deepEqual(review, { refusals: [], moved: [{ file: OLD_TITLE, into: [NEW_TITLE] }] });
});

test("a positions file whose votes went into other.csv is accepted", async () => {
  const published = positions({ [OLD_TITLE]: ["V1", "V2"], [OTHER]: ["V3"] });
  const review = await reviewOfPositions(published, positions({ [OTHER]: ["V3", "V1", "V2"] }));
  assert.deepEqual(review, { refusals: [], moved: [{ file: OLD_TITLE, into: [OTHER] }] });
  const split = await reviewOfPositions(published, positions({ [NEW_TITLE]: ["V1"], [OTHER]: ["V3", "V2"] }));
  assert.deepEqual(split, { refusals: [], moved: [{ file: OLD_TITLE, into: [NEW_TITLE, OTHER] }] });
});

test("a renamed positions file that lost a single vote is refused", async () => {
  const published = positions({ [OLD_TITLE]: ["V1", "V2"], [OTHER]: ["V3"] });
  const review = await reviewOfPositions(published, positions({ [NEW_TITLE]: ["V1"], [OTHER]: ["V3"] }));
  assert.deepEqual(review, { refusals: [{ guard: "entry-missing", file: OLD_TITLE }], moved: [] });
});

test("a positions file without any vote is refused when it leaves the catalog", async () => {
  const review = await reviewOfPositions(positions({ [OLD_TITLE]: [], [OTHER]: ["V3"] }), positions({ [OTHER]: ["V3"] }));
  assert.deepEqual(review, { refusals: [{ guard: "entry-missing", file: OLD_TITLE }], moved: [] });
});

test("only positions files of the same folder can take in a missing entry's columns", async () => {
  const outside = await reviewOfPositions(positions({ "deputies/major-votes.csv": ["V1"], [OTHER]: ["V1"] }), positions({ [OTHER]: ["V1"] }));
  assert.deepEqual(outside, { refusals: [{ guard: "entry-missing", file: "deputies/major-votes.csv" }], moved: [] });
});

const TITLES = { file: "deputies/votes/titles.csv", key: "deputy_id", columns: [{ name: "V1", type: "text" }], rows: [["PA1", "t"]] };
const withTitles = (contents: Contents): Contents => ({ ...contents, tables: [...contents.tables, TITLES] });

test("a missing table is refused even when a positions file of its folder holds all its columns", async () => {
  const review = await reviewOfPositions(positions({ [OTHER]: ["V1"] }, withTitles(standard())), positions({ [OTHER]: ["V1"] }));
  assert.deepEqual(review, { refusals: [{ guard: "entry-missing", file: TITLES.file }], moved: [] });
});

test("a table's columns do not take in a missing positions file's votes", async () => {
  const review = await reviewOfPositions(positions({ [OLD_TITLE]: ["V1"] }, withTitles(standard())), positions({ [OTHER]: ["V3"] }, withTitles(standard())));
  assert.deepEqual(review, { refusals: [{ guard: "entry-missing", file: OLD_TITLE }], moved: [] });
});

test("a positions file that keeps its name but loses a vote is refused for that vote", async () => {
  const published = positions({ [OLD_TITLE]: ["V1", "V2", "V3"], [OTHER]: ["V4"] });
  const review = await reviewOfPositions(published, positions({ [OLD_TITLE]: ["V1", "V2"], [OTHER]: ["V4"] }));
  assert.deepEqual(review, { refusals: [{ guard: "column-missing", file: OLD_TITLE, column: "V3" }], moved: [] });
});

test("a positions file whose name another bill takes over is accepted when its votes are in another file of its folder", async () => {
  const published = positions({ [OLD_TITLE]: ["V1", "V2"], [OTHER]: ["V3"] });
  const review = await reviewOfPositions(published, positions({ [OLD_TITLE]: ["V4"], [NEW_TITLE]: ["V2", "V1"], [OTHER]: ["V3"] }));
  assert.deepEqual(review, { refusals: [], moved: [] });
});

test("a moved entry is described with the file it left and the files that hold its columns", () => {
  const described = describeMoved({ file: snapshotPath(OLD_TITLE), into: [snapshotPath(NEW_TITLE), snapshotPath(OTHER)] });
  assert.equal(described, `${OLD_TITLE} left the catalog, all its columns are in ${NEW_TITLE}, ${OTHER}`);
});
