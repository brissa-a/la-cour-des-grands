export type Frames = { readonly request: (callback: () => void) => number; readonly cancel: (handle: number) => void; readonly now: () => number }

// Moves the view from `from` to `to`, in milliseconds since the glide started, and says whether the glide is done.
export type GlideFrame = (from: number, to: number) => boolean

// `halted` tells whether this very press stopped a glide; `listen` returns what forgets the figure and stops its glide.
export type Coast = {
  readonly start: (frame: GlideFrame) => void
  readonly stop: () => void
  readonly halted: (press: Event) => boolean
  readonly listen: (page: EventTarget, figure: readonly EventTarget[]) => () => void
}

const FIGURE_STOPS = ["wheel", "gesturestart"]

// A press anywhere on the page, of any button, stops the glide, as a wheel turn or Safari's pinch on the figure does.
export function createCoast(frames: Frames): Coast {
  let pending: number | null = null
  let stoppedBy: Event | null = null

  const stopBy = (event: Event | null) => {
    if (pending === null) return
    frames.cancel(pending)
    pending = null
    stoppedBy = event
  }
  const stop = () => stopBy(null)

  const start = (frame: GlideFrame) => {
    stop()
    const began = frames.now()
    let from = 0
    const next = () => {
      const to = frames.now() - began
      const done = frame(from, to)
      from = to
      pending = done ? null : frames.request(next)
    }
    pending = frames.request(next)
  }

  const listen = (page: EventTarget, figure: readonly EventTarget[]) => {
    page.addEventListener("pointerdown", stopBy, { capture: true })
    for (const target of figure) for (const type of FIGURE_STOPS) target.addEventListener(type, stop)
    return () => {
      stop()
      page.removeEventListener("pointerdown", stopBy, { capture: true })
      for (const target of figure) for (const type of FIGURE_STOPS) target.removeEventListener(type, stop)
    }
  }

  return { start, stop, halted: press => press === stoppedBy, listen }
}
