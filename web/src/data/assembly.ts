import { loadCatalog, type Catalog } from "./catalog.ts"
import { loadCsv } from "./csv.ts"
import { deputiesOf, loadAssemblyTables, type Deputies } from "./deputies.ts"
import { deputyId, type DeputyId } from "./deputyId.ts"
import type { InOffice, Seated, Sitting as SittingOf } from "./office.ts"
import type { Civility, ConstituencyLabel, Group, Person } from "./person.ts"
import type { Seat } from "./seats.ts"
import type { ReadText, Snapshot } from "./source.ts"
import { parseViewBox, type ViewBox } from "./viewBox.ts"

export type { Civility, ConstituencyLabel, DeputyId, Group, Person, Seat }

export type Deputy = InOffice<Person>

export type SeatedDeputy = Seated<Person>

export type Sitting = SittingOf<Person>

export type Background = { box: ViewBox; markup: string }

export type Assembly = Deputies & {
  catalog: Catalog
  background: Background
}

export async function loadAssembly({ root, read }: Snapshot): Promise<Assembly> {
  const catalogLoaded = loadCatalog(read)
  const [catalog, tables, svg] = await Promise.all([catalogLoaded, loadAssemblyTables(read, catalogLoaded), read("seats/hemicycle.svg")])
  return { ...deputiesOf(root, tables), catalog, background: parseBackground(svg) }
}

function parseBackground(svg: string): Background {
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement
  const box = parseViewBox(root.getAttribute("viewBox") ?? "")
  if (root.nodeName !== "svg" || !box) throw new Error("hemicycle.svg: not an svg with a valid viewBox")
  return { box, markup: root.innerHTML }
}

export async function loadOfficialPages(read: ReadText): Promise<ReadonlyMap<DeputyId, string>> {
  const rows = await loadCsv(read, "deputies/links.csv", ["deputy_id", "official_page"])
  return new Map(rows.map(r => [deputyId(r.deputy_id), r.official_page]))
}

export async function loadCommunes(read: ReadText): Promise<ReadonlyMap<DeputyId, string>> {
  const rows = await loadCsv(read, "deputies/communes.csv", ["deputy_id", "communes"])
  return new Map(rows.map(r => [deputyId(r.deputy_id), r.communes]))
}
