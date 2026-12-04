import type { FormName } from "../forms/registry.ts"

const WHOLE_VIEW_LABELS: { readonly [F in FormName]: string } = {
  hemicycle: "Revoir tout l'hémicycle",
  columns: "Revoir toutes les colonnes",
  halfRings: "Revoir tout le demi-cercle",
  map: "Revoir toute la carte",
}

export function wholeViewLabel(form: FormName): string {
  return WHOLE_VIEW_LABELS[form]
}

// From the approved mockup (v17): the pill keeps 16 px from the stage's sides and 8 px from what stands beside it at the bottom.
const MARGIN = 16
const GAP = 8

export type Span = { readonly left: number; readonly right: number }

// The pill is centred at the bottom of the stage, moved left only as far as the legend's column and the controls to its right ask,
// and never closer than the margin to the stage's left side. `besideLefts` are the left sides of those, in the stage's coordinates.
export function pillCentre(stage: Span, besideLefts: readonly number[], width: number): number {
  const half = width / 2
  const free = Math.min(stage.right - MARGIN, ...besideLefts) - GAP
  return Math.max(stage.left + MARGIN + half, Math.min((stage.left + stage.right) / 2, free - half))
}

// `controlLefts` are measured in the page, `legendLeft` in the stage, as the block is placed.
export type PillMeasures = {
  readonly stageLeft: number
  readonly stageWidth: number
  readonly controlLefts: readonly number[]
  readonly legendLeft: number | null
  readonly width: number
}

export function pillCentreOnStage({ stageLeft, stageWidth, controlLefts, legendLeft, width }: PillMeasures): number {
  const controls = controlLefts.map(left => left - stageLeft)
  return pillCentre({ left: 0, right: stageWidth }, legendLeft === null ? controls : [...controls, legendLeft], width)
}
