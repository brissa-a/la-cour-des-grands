import type { DataVersion } from "../../web/src/data/version.ts"
import type { SideLegend } from "../../web/src/layout/sideLegend.ts"
import { figureLegend } from "../../web/src/share/figure.ts"
import type { CanonicalView } from "./canonical.ts"
import type { ClientId } from "./client.ts"
import { within, type RenderQueue } from "./queue.ts"
import { reasonOf } from "./reason.ts"
import type { Release } from "./releases.ts"

export type Asker = { readonly kind: "visitor" } | { readonly kind: "linkPreview"; readonly client: ClientId }

export const VISITOR: Asker = { kind: "visitor" }

export type DrawLegend = (release: Release, view: CanonicalView) => Promise<SideLegend | null>

export type Legends = {
  readonly of: (release: Release, view: CanonicalView, asker: Asker) => Promise<SideLegend | null>
}

export type LegendsDeps = {
  readonly queue: RenderQueue<SideLegend | null>
  readonly draw: DrawLegend
  readonly waitMs: number
  readonly kept: number
  readonly logFailed: (version: DataVersion, reason: string) => void
}

export const drawLegend: DrawLegend = async ({ data }, { shared }) => figureLegend(shared.view, data.votes, await data.figure())

export function createLegends({ queue, draw, waitMs, kept, logFailed }: LegendsDeps): Legends {
  const known = new Map<string, { readonly legend: SideLegend | null }>()

  function remember(key: string, legend: SideLegend | null): void {
    known.delete(key)
    known.set(key, { legend })
    for (const oldest of known.keys()) {
      if (known.size <= kept) return
      known.delete(oldest)
    }
  }

  return {
    of: async (release, view, asker) => {
      const key = `${release.version}/${view.image}`
      const hit = known.get(key)
      if (hit !== undefined) {
        remember(key, hit.legend)
        return hit.legend
      }
      switch (asker.kind) {
        case "visitor":
          return null
        case "linkPreview": {
          const drawing = queue.run(key, asker.client, "wait", async () => {
            try {
              const legend = await draw(release, view)
              remember(key, legend)
              return legend
            } catch (error) {
              logFailed(release.version, reasonOf(error))
              throw error
            }
          })
          const legend = await within(drawing.then(outcome => (outcome.kind === "done" ? outcome.value : null)), waitMs)
          return legend === "late" ? null : legend
        }
      }
    },
  }
}
