import Papa from "papaparse"

export type Row<C extends string> = Readonly<Record<C, string>>

export type CsvRead<C extends string> = { readonly kind: "read"; readonly rows: Row<C>[] } | { readonly kind: "unreadable"; readonly reason: string }

export function readCsv<const C extends string, const O extends string = never>(
  path: string,
  text: string,
  columns: readonly C[],
  optionalColumns: readonly O[] = [],
): CsvRead<C | NoInfer<O>> {
  const { data, meta, errors } = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true })
  const [error] = errors
  if (error) return { kind: "unreadable", reason: `${path}: ${error.message}` }
  const header = new Set(meta.fields)
  const missing = columns.filter(c => !header.has(c))
  if (missing.length) return { kind: "unreadable", reason: `${path}: missing columns ${missing.join(", ")}` }
  for (const column of optionalColumns) if (!header.has(column)) for (const row of data) row[column] = ""
  // oxlint-disable-next-line typescript/consistent-type-assertions -- Papa reports any row with too few fields as an error, so with no error each row has every column of the header, which holds every required column, and each optional column the header lacks was just set to ""
  return { kind: "read", rows: data as Row<C | O>[] }
}

export function parseCsv<const C extends string, const O extends string = never>(
  path: string,
  text: string,
  columns: readonly C[],
  optionalColumns?: readonly O[],
): Row<C | NoInfer<O>>[] {
  const read = readCsv(path, text, columns, optionalColumns)
  if (read.kind === "unreadable") throw new Error(read.reason)
  return read.rows
}

// The named columns alone, read row by row: a bill's positions file holds a column per vote, which a full reading turns into some 45 MB of rows.
export function parseCsvColumns<const C extends string>(path: string, text: string, columns: readonly C[]): Row<C>[] {
  const read: { header: readonly string[] | null; problem: string | null } = { header: null, problem: null }
  const rows: Row<C>[] = []
  Papa.parse<string[]>(text, {
    skipEmptyLines: true,
    step: ({ data, errors }, parser) => {
      const { header } = read
      read.problem = errors[0]?.message ?? (header === null ? missingColumns(data, columns) : fieldCountProblem(data, header))
      if (read.problem !== null) parser.abort()
      else if (header === null) read.header = data
      else rows.push(projected(header, data, columns))
    },
  })
  if (read.problem !== null) throw new Error(`${path}: ${read.problem}`)
  return rows
}

function missingColumns(header: readonly string[], columns: readonly string[]): string | null {
  const missing = columns.filter(column => !header.includes(column))
  return missing.length ? `missing columns ${missing.join(", ")}` : null
}

function fieldCountProblem(row: readonly string[], header: readonly string[]): string | null {
  return row.length === header.length ? null : `expected ${header.length} fields but parsed ${row.length}`
}

function projected<const C extends string>(header: readonly string[], row: readonly string[], columns: readonly C[]): Row<C> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- the header holds every column, checked on its line, and this row has as many cells as the header
  return Object.fromEntries(columns.map(column => [column, row[header.indexOf(column)]])) as Row<C>
}
