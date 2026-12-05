import { constituencyCode, type ConstituencyCode } from "../address/codes.ts"
import { valuesTablePath, type Catalog } from "./catalog.ts"
import { loadCsv, type Row } from "./csv.ts"
import { deputyId, type DeputyId } from "./deputyId.ts"
import { officeOf, type Office } from "./office.ts"
import { CIVILITIES, INIT_COLUMNS, type ConstituencyLabel, type Group, type InitRow, type Person } from "./person.ts"
import { parseSeatRows, SEAT_COLUMNS, SEAT_OPTIONAL_COLUMNS, SEATS_FILE, seatProblemWarning, type SeatRow } from "./seats.ts"
import { photoUrl } from "./snapshotPath.ts"
import type { ReadText } from "./source.ts"

export type Deputies = Office<Person> & {
  initRows: ReadonlyMap<DeputyId, Readonly<Record<string, string>>>
  people: ReadonlyMap<DeputyId, Person>
  constituencyLabels: ReadonlyMap<ConstituencyCode, ConstituencyLabel>
}

const GROUP_VALUE_COLUMNS = ["value", "label_fr", "short_fr", "color"] as const

export type AssemblyTables = {
  readonly groupRows: readonly Row<(typeof GROUP_VALUE_COLUMNS)[number]>[]
  readonly rows: readonly InitRow[]
  readonly seatRows: readonly SeatRow[]
}

export async function loadAssemblyTables(read: ReadText, catalog: Promise<Catalog>): Promise<AssemblyTables> {
  const [groupRows, rows, seatRows] = await Promise.all([
    catalog.then(loaded => loadCsv(read, valuesTablePath(loaded, "deputies/init.csv", "group"), GROUP_VALUE_COLUMNS)),
    loadCsv(read, "deputies/init.csv", INIT_COLUMNS),
    loadCsv(read, SEATS_FILE, SEAT_COLUMNS, SEAT_OPTIONAL_COLUMNS),
  ])
  return { groupRows, rows, seatRows }
}

export function deputiesOf(root: string, { groupRows, rows, seatRows }: AssemblyTables): Deputies {
  const groupByName = new Map(groupRows.map((r): [string, Group] => [r.value, { name: r.value, short: r.short_fr, color: r.color }]))
  const people = rows.map((row): Person => {
    const group = groupByName.get(row.group)
    if (!group) throw new Error(`deputies/values/group.csv: no group ${row.group}`)
    const civility = CIVILITIES.find(c => c === row.civility)
    if (!civility) throw new Error(`deputies/init.csv: ${row.deputy_id} has civility ${row.civility}`)
    const photo = photoUrl(root, row.photo)
    if (photo === null && row.photo !== "") console.warn(`deputies/init.csv: ${row.deputy_id} has photo ${row.photo}, not a path in the data version`)
    return { ...row, civility, photo, id: deputyId(row.deputy_id), politicalGroup: group }
  })
  const inOffice = people.filter(p => p.in_office === "yes")

  const plan = parseSeatRows(seatRows, new Set(inOffice.map(p => p.id)))
  for (const problem of plan.problems) console.warn(seatProblemWarning(problem))

  return {
    ...officeOf(inOffice, plan),
    initRows: new Map(rows.map(r => [deputyId(r.deputy_id), r])),
    people: new Map(people.map(p => [p.id, p])),
    constituencyLabels: constituencyLabels(rows),
  }
}

function constituencyLabels(rows: readonly InitRow[]): ReadonlyMap<ConstituencyCode, ConstituencyLabel> {
  const labels = new Map<ConstituencyCode, ConstituencyLabel>()
  for (const { constituency, department, department_number, constituency_number } of rows) {
    const code = constituencyCode(constituency)
    if (code) labels.set(code, { department, department_number, constituency_number })
  }
  return labels
}
