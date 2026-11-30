import type { Anchor, Point, Rect } from "../preview/placement.ts"

// From the approved mockup (v16): how far what is revealed keeps from the stage's edges and from what stays on the screen.
const MARGIN = 16
const PAD = 8

// As in the mockup, a word of the phrase or a button of the legend reached with the keyboard while zoomed is slid into the free area, clear of
// what stays on the screen: whole if it can be, else its start, even over what stays there when nothing else fits.
export function revealShift(target: Rect, stage: Rect, fixed: readonly Rect[]): Point | null {
  const free = { left: stage.left + MARGIN, top: stage.top + MARGIN, right: stage.right - MARGIN, bottom: stage.bottom - MARGIN }
  const start = {
    left: target.left,
    top: target.top,
    right: target.left + Math.min(target.right - target.left, (free.right - free.left) / 2),
    bottom: target.top + Math.min(target.bottom - target.top, (free.bottom - free.top) / 2),
  }
  const shift = clearOf(target, free, fixed) ?? clearOf(start, free, fixed) ?? within(start, free, ORIGIN)
  return shift.x !== 0 || shift.y !== 0 ? shift : null
}

const ORIGIN = { x: 0, y: 0 }

export type Focus = { readonly target: Rect; readonly byKeyboard: boolean }

// A press of the mouse would otherwise move its button from under the pointer before the click; an overlay with no size stays nowhere.
export function focusReveal(zoomedIn: boolean, { target, byKeyboard }: Focus, stage: Rect, fixed: readonly Rect[]): Point | null {
  if (!zoomedIn || !byKeyboard) return null
  return revealShift(target, stage, fixed.filter(rect => rect.right > rect.left && rect.bottom > rect.top))
}

export function stepReveal(zoomedIn: boolean, dot: Anchor, stage: Rect, fixed: readonly Rect[]): Point | null {
  const target = { left: dot.x - dot.radius, top: dot.y - dot.radius, right: dot.x + dot.radius, bottom: dot.y + dot.radius }
  return focusReveal(zoomedIn, { target, byKeyboard: true }, stage, fixed)
}

function clearOf(box: Rect, free: Rect, fixed: readonly Rect[]): Point | null {
  if (box.right - box.left > free.right - free.left || box.bottom - box.top > free.bottom - free.top) return null
  const xs = [0, ...fixed.flatMap(rect => [rect.left - PAD - box.right, rect.right + PAD - box.left])]
  const ys = [0, ...fixed.flatMap(rect => [rect.top - PAD - box.bottom, rect.bottom + PAD - box.top])]
  let best: Point | null = null
  for (const x of xs)
    for (const y of ys) {
      const { x: dx, y: dy } = within(box, free, { x, y })
      const moved = { left: box.left + dx, top: box.top + dy, right: box.right + dx, bottom: box.bottom + dy }
      if (fixed.some(rect => meets(moved, rect))) continue
      if (!best || Math.abs(dx) + Math.abs(dy) < Math.abs(best.x) + Math.abs(best.y)) best = { x: dx, y: dy }
    }
  return best
}

// The shift nearest to `shift` that keeps a box no larger than the free area inside it.
function within(box: Rect, free: Rect, shift: Point): Point {
  return { x: Math.max(free.left - box.left, Math.min(free.right - box.right, shift.x)), y: Math.max(free.top - box.top, Math.min(free.bottom - box.bottom, shift.y)) }
}

function meets(box: Rect, rect: Rect): boolean {
  return box.left < rect.right + PAD && rect.left - PAD < box.right && box.top < rect.bottom + PAD && rect.top - PAD < box.bottom
}
