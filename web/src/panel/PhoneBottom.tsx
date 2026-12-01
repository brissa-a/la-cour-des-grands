import type { ReactNode } from "react"
import type { DeputyId, Person } from "../data/assembly.ts"
import type { ColorLine } from "../preview/lines.ts"
import type { Direction } from "../preview/neighbours.ts"
import type { PreviewStore } from "../preview/previewStore.ts"
import { Reader } from "../preview/Reader.tsx"
import { usePreview } from "../preview/usePreview.ts"
import { readerOf } from "./bottomSheet.ts"

type Props = {
  sheet: ReactNode
  sheetUp: boolean
  store: PreviewStore
  people: ReadonlyMap<DeputyId, Person>
  readerLine: (id: DeputyId) => ColorLine | null
  onOpen: (id: DeputyId) => void
  onStep: (from: DeputyId, direction: Direction) => void
}

// The sheet stays mounted under the reader, so that its search and the votes found in this visit outlive a look at a deputy.
export function PhoneBottom({ sheet, sheetUp, store, people, readerLine, onOpen, onStep }: Props) {
  const { card } = usePreview(store)
  const reader = readerOf(card, sheetUp)
  const deputy = reader === null ? undefined : people.get(reader)
  return (
    <div className="phone-bottom">
      <div className="phone-sheet-slot" hidden={deputy !== undefined}>
        {sheet}
      </div>
      {deputy && <Reader deputy={deputy} colorLine={readerLine} onOpen={onOpen} onStep={onStep} onClose={() => store.dismiss()} />}
    </div>
  )
}
