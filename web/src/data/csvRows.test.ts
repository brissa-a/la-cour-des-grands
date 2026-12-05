import assert from "node:assert/strict"
import { test } from "node:test"
import { parseCsv, parseCsvColumns, readCsv } from "./csvRows.ts"

test("an optional column the header lacks reads as an empty cell on every row, while one it holds keeps its cells and an undeclared one adds none", () => {
  assert.deepEqual(parseCsv("t.csv", "id,note\na,x\nb,\n", ["id"], ["note", "extra"]), [
    { id: "a", note: "x", extra: "" },
    { id: "b", note: "", extra: "" },
  ])
  assert.deepEqual(parseCsv("t.csv", "id,note\na,x\n", ["id"]), [{ id: "a", note: "x" }])
  assert.deepEqual(readCsv("t.csv", "id,note\na,x\n", ["id"]), { kind: "read", rows: [{ id: "a", note: "x" }] })
})

test("a header without some required columns is refused naming the file and each missing column, optional ones aside", () => {
  assert.deepEqual(readCsv("t.csv", "id,note\na,x\n", ["id", "seat"]), { kind: "unreadable", reason: "t.csv: missing columns seat" })
  assert.throws(() => parseCsv("t.csv", "id,note\na,x\n", ["id", "seat", "deputy"], ["extra"]), { message: "t.csv: missing columns seat, deputy" })
})

test("a row with fewer cells than the header is refused naming the file, so no row read lacks a column", () => {
  assert.throws(() => parseCsv("t.csv", "id,note,more\na,x,1\nb,y\n", ["id"], ["more"]), { message: "t.csv: Too few fields: expected 3 fields but parsed 2" })
})

test("reading only some columns gives each row the cells a full reading gives it in those columns, quoted cells and blank lines included", () => {
  const text = 'id,a,"b, quoted",c\nx,1,"two, ""2""",3\n\ny,,5,6\n'
  assert.deepEqual(
    parseCsvColumns("t.csv", text, ["c", "b, quoted"]),
    parseCsv("t.csv", text, ["c", "b, quoted"]).map(row => ({ c: row.c, "b, quoted": row["b, quoted"] })),
  )
  assert.deepEqual(parseCsvColumns("t.csv", text, ["id", "c"]), [{ id: "x", c: "3" }, { id: "y", c: "6" }])
})

test("reading only some columns refuses, naming the file, a missing column, a row too short or too long and an open quote, all of which a full reading refuses", () => {
  const refused: readonly (readonly [string, readonly string[], string])[] = [
    ["id,note\na,x\n", ["id", "seat", "deputy"], "t.csv: missing columns seat, deputy"],
    ["id,note,more\na,x,1\nb,y\n", ["id"], "t.csv: expected 3 fields but parsed 2"],
    ["id,note\na,x,1\n", ["id"], "t.csv: expected 2 fields but parsed 3"],
    ['id,note\na,"x\n', ["id"], "t.csv: Quoted field unterminated"],
  ]
  for (const [text, columns, message] of refused) {
    assert.equal(readCsv("t.csv", text, columns).kind, "unreadable", text)
    assert.throws(() => parseCsvColumns("t.csv", text, columns), { message }, text)
  }
})
