import assert from "node:assert/strict"
import { test } from "node:test"
import { loadCatalog } from "../data/catalog.ts"
import { FILES, readerOf } from "../share/fixture.test.ts"
import { parseCells } from "./positions.ts"
import { createVoteSource, loadVoteIndex, voteColumns, wholeFiles } from "./sources.ts"

const READ = readerOf(FILES)
const CATALOG = await loadCatalog(READ)
const INDEX = await loadVoteIndex(READ, CATALOG)

test("reading a vote's column alone gives every vote the cells the site reads from its whole file", async () => {
  const whole = wholeFiles(READ)
  const column = voteColumns(READ)
  assert.ok(INDEX.byId.size > 1)
  for (const { id, file } of INDEX.byId.values()) assert.deepEqual(parseCells(await column(file, id), id, file), parseCells(await whole(file, id), id, file), id)
})

test("a vote source lists the data's votes", async () => {
  const source = createVoteSource(CATALOG, new Map(), READ, voteColumns(READ))
  assert.deepEqual(await source.index(), INDEX)
})
