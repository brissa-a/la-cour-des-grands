import type { Catalog } from "./catalog.ts"
import { loadCsv, type Row } from "./csv.ts"
import { deputyId, type DeputyId } from "./deputyId.ts"
import type { ReadText } from "./source.ts"

export type FeatureKey = `${string}:${string}`

type FeatureBase = { readonly key: FeatureKey; readonly file: string; readonly column: string; readonly title: string }

export type CategoryFeature = FeatureBase & { readonly kind: "category"; readonly values: string }

export type NumberFeature = FeatureBase & { readonly kind: "number" }

export type ColorableFeature = CategoryFeature | NumberFeature

export type ValueRow = { value: string; label: string; short: string | undefined; color: string | undefined }

export const INIT_FILE = "deputies/init.csv"

export function featureKey(file: string, column: string): FeatureKey {
  return `${file}:${column}`
}

export function colorableFeatures(catalog: Catalog, hidden: ReadonlySet<FeatureKey>): ColorableFeature[] {
  return catalog.files.flatMap(file =>
    file.entity === "deputy"
      ? file.features.flatMap((feature): ColorableFeature[] => {
          const key = featureKey(file.file, feature.column)
          if (hidden.has(key)) return []
          const base = { key, file: file.file, column: feature.column, title: feature.title }
          if (feature.type === "category") return [{ ...base, kind: "category", values: feature.values }]
          if (feature.type === "number") return [{ ...base, kind: "number" }]
          return []
        })
      : [],
  )
}

export type InitRows = ReadonlyMap<DeputyId, Readonly<Record<string, string>>>

export function createFeatureStore(initRows: InitRows, read: ReadText) {
  const files = new Map<string, Promise<InitRows>>([
    [INIT_FILE, Promise.resolve(initRows)],
  ])
  const tables = new Map<string, Promise<ValueRow[]>>()

  const fileRows = (file: string) =>
    keptUnlessFailed(files, file, () => loadCsv(read, file, ["deputy_id"]).then(r => new Map(r.map(row => [deputyId(row.deputy_id), row]))))

  return {
    async values(feature: ColorableFeature): Promise<ReadonlyMap<DeputyId, string>> {
      const rows = await fileRows(feature.file)
      const values = new Map<DeputyId, string>()
      for (const [id, row] of rows) {
        const value = row[feature.column]
        if (value) values.set(id, value)
      }
      return values
    },

    valuesTable(path: string): Promise<ValueRow[]> {
      return keptUnlessFailed(tables, path, () =>
        loadCsv(read, path, ["value", "label_fr"]).then(rows =>
          rows.map((row: Row<"value" | "label_fr"> & Partial<Row<"short_fr" | "color">>) => ({
            value: row.value,
            label: row.label_fr,
            short: row.short_fr || undefined,
            color: row.color || undefined,
          })),
        ),
      )
    },
  }
}

export type FeatureStore = ReturnType<typeof createFeatureStore>

function keptUnlessFailed<T>(kept: Map<string, Promise<T>>, key: string, load: () => Promise<NoInfer<T>>): Promise<T> {
  const known = kept.get(key)
  if (known) return known
  const loading = load()
  kept.set(key, loading)
  loading.catch(() => kept.delete(key))
  return loading
}
