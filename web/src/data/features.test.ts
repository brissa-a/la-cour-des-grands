import assert from "node:assert/strict"
import { test } from "node:test"
import { deputyId } from "./deputyId.ts"
import { createFeatureStore, featureKey, INIT_FILE, type NumberFeature } from "./features.ts"

const TABLE = "values/civ.csv"
const FILE = "deputies/more.csv"
const SIZE: NumberFeature = { kind: "number", key: featureKey(FILE, "size"), file: FILE, column: "size", title: "Taille" }
const AGE: NumberFeature = { kind: "number", key: featureKey(INIT_FILE, "age"), file: INIT_FILE, column: "age", title: "Âge" }
const TEXTS: Readonly<Record<string, string>> = { [TABLE]: "value,label_fr\nF,Femme\n", [FILE]: "deputy_id,size\nPA0,180\n" }

function reader(texts: Readonly<Record<string, string>>, failures = 0) {
  const reads: string[] = []
  let left = failures
  const read = (path: string) => {
    reads.push(path)
    if (left > 0) {
      left--
      return Promise.reject(new Error(`${path}: timeout`))
    }
    const text = texts[path]
    return text === undefined ? Promise.reject(new Error(`${path}: not found`)) : Promise.resolve(text)
  }
  return { read, reads }
}

test("a values table that failed to load is fetched again when asked again, and once loaded is fetched no more", async () => {
  const { read, reads } = reader(TEXTS, 1)
  const store = createFeatureStore(new Map(), read)
  await assert.rejects(store.valuesTable(TABLE), /timeout/)
  const table = [{ value: "F", label: "Femme", short: undefined, color: undefined }]
  assert.deepEqual(await store.valuesTable(TABLE), table)
  assert.deepEqual(await store.valuesTable(TABLE), table)
  assert.deepEqual(reads, [TABLE, TABLE])
})

test("a feature's file that failed to load is fetched again when asked again, and once loaded is fetched no more", async () => {
  const { read, reads } = reader(TEXTS, 1)
  const store = createFeatureStore(new Map(), read)
  await assert.rejects(store.values(SIZE), /timeout/)
  const values = new Map([[deputyId("PA0"), "180"]])
  assert.deepEqual(await store.values(SIZE), values)
  assert.deepEqual(await store.values(SIZE), values)
  assert.deepEqual(reads, [FILE, FILE])
})

test("asks made while a load is under way share it rather than fetch again", async () => {
  const { read, reads } = reader(TEXTS)
  const store = createFeatureStore(new Map(), read)
  await Promise.all([store.valuesTable(TABLE), store.valuesTable(TABLE), store.values(SIZE), store.values(SIZE)])
  assert.deepEqual(reads, [TABLE, FILE])
})

test("a feature of the first file is read from its rows already loaded, and a deputy whose cell is empty has no value", async () => {
  const { read, reads } = reader({})
  const store = createFeatureStore(new Map([[deputyId("PA0"), { age: "57" }], [deputyId("PA1"), { age: "" }]]), read)
  assert.deepEqual(await store.values(AGE), new Map([[deputyId("PA0"), "57"]]))
  assert.deepEqual(reads, [])
})

test("a values table gives each value its short label and colour when it has them, and none for an empty cell", async () => {
  const { read } = reader({ [TABLE]: "value,label_fr,short_fr,color\nF,Femme,Mme,#c00\nH,Homme,,\n" })
  assert.deepEqual(await createFeatureStore(new Map(), read).valuesTable(TABLE), [
    { value: "F", label: "Femme", short: "Mme", color: "#c00" },
    { value: "H", label: "Homme", short: undefined, color: undefined },
  ])
})

test("a values table without its label column, or a feature's file without its deputy column, is refused", async () => {
  const { read } = reader({ [TABLE]: "value,short_fr\nF,Mme\n", [FILE]: "id,size\nPA0,180\n" })
  const store = createFeatureStore(new Map(), read)
  await assert.rejects(store.valuesTable(TABLE), /missing columns label_fr/)
  await assert.rejects(store.values(SIZE), /missing columns deputy_id/)
})
