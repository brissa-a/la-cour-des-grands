// staging-data.sh sends this to a container of the pipeline's image on stdin, the staging's data volume read-only: where its data stands.
// The argument is the data root, /data by default.
import { readFileSync } from "node:fs"
import { join } from "node:path"

const v2 = join(process.argv[2] ?? "/data", "v2")

function json(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"))
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null
    throw error
  }
}

const text = (value: unknown, key: string): string | null => {
  if (typeof value !== "object" || value === null || !(key in value)) return null
  const field: unknown = new Map<string, unknown>(Object.entries(value)).get(key)
  return typeof field === "string" || typeof field === "number" ? String(field) : null
}

const current = json(join(v2, "current.json"))
const version = text(current, "version")
if (version === null || !/^[0-9a-f]{40}$/.test(version)) {
  console.log(`${v2}/current.json names no version: no data published`)
  process.exit(1)
}
console.log(`current version: ${version}, published ${text(current, "publishedAt") ?? "at an unknown date"}`)

const map = json(join(v2, version, "constituencies/map.geojson"))
const features = typeof map === "object" && map !== null && "features" in map && Array.isArray(map.features) ? map.features.length : null
console.log(map === null ? "constituencies/map.geojson: absent" : `constituencies/map.geojson: ${features ?? "no feature list, so no"} constituencies`)

const last = json(join(v2, ".runs/last.json"))
console.log(last === null ? "last run: none recorded" : `last run: ${text(last, "status") ?? "unknown"}, exit ${text(last, "exitCode") ?? "unknown"}, finished ${text(last, "finishedAt") ?? "unknown"}`)
