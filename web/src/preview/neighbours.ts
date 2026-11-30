export type Direction = "left" | "right"

export function step<Id>(lines: readonly (readonly Id[])[], id: Id, direction: Direction, passed: Id | null = null): Id | null {
  const by = direction === "left" ? -1 : 1
  for (const line of lines) {
    const at = line.indexOf(id)
    if (at === -1) continue
    const next = line[at + by]
    return (next === passed ? line[at + by + by] : next) ?? null
  }
  return null
}
