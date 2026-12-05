import assert from "node:assert/strict"
import { test } from "node:test"
import type { SideLegend } from "../../web/src/layout/sideLegend.ts"
import type { CanonicalView } from "./canonical.ts"
import { clientId } from "./client.ts"
import { DATA, NEW, OLD, viewOf } from "./fixture.test.ts"
import { createLegends, VISITOR, type Asker, type DrawLegend, type Legends } from "./legends.ts"
import { renderQueue } from "./queue.ts"
import type { Release } from "./releases.ts"

const ROBOT: Asker = { kind: "linkPreview", client: clientId("192.0.2.1") }
const CURRENT: Release = { version: NEW, data: DATA }
const VIEW = viewOf("vote=VTANR5L17V242&color=vote")

type Drawn = { readonly release: Release; readonly view: CanonicalView; readonly finish: (legend: SideLegend) => void; readonly fail: (error: Error) => void }

function aLegend(): SideLegend {
  return { kind: "values", values: [], emptySeats: null }
}

function setUp({ waitMs = 1_000, kept = 10, settle = "now" }: { waitMs?: number; kept?: number; settle?: "now" | "byHand" } = {}) {
  const drawn: Drawn[] = []
  const failures: string[] = []
  const draw: DrawLegend = (release, view) => {
    const { promise, resolve, reject } = Promise.withResolvers<SideLegend>()
    drawn.push({ release, view, finish: resolve, fail: reject })
    if (settle === "now") resolve(aLegend())
    return promise
  }
  const legends: Legends = createLegends({
    queue: renderQueue<SideLegend | null>({ concurrency: 1, capacity: 4, perClient: 2, timeoutMs: 10_000 }),
    draw,
    waitMs,
    kept,
    logFailed: (version, reason) => failures.push(`${version} ${reason}`),
  })
  return { legends, drawn, failures }
}

test("a visitor never has a legend drawn, and gets the one a link preview robot had drawn for the same view", async () => {
  const { legends, drawn } = setUp()
  assert.equal(await legends.of(CURRENT, VIEW, VISITOR), null)
  assert.equal(drawn.length, 0)
  const legend = await legends.of(CURRENT, VIEW, ROBOT)
  assert.ok(legend !== null)
  assert.equal(await legends.of(CURRENT, VIEW, VISITOR), legend)
  assert.equal(drawn.length, 1)
})

test("a legend is kept per data version and drawn figure: photos or a vote kept but not shown share it, another version draws its own", async () => {
  const { legends, drawn } = setUp()
  const legend = await legends.of(CURRENT, viewOf("color=deputies%2Finit.csv%3Aage"), ROBOT)
  assert.equal(await legends.of(CURRENT, viewOf("vote=VTANR5L17V1&color=deputies%2Finit.csv%3Aage&showPic=true"), ROBOT), legend)
  assert.notEqual(await legends.of({ version: OLD, data: DATA }, viewOf("color=deputies%2Finit.csv%3Aage"), ROBOT), legend)
  assert.deepEqual(drawn.map(({ release, view }) => `${release.version} ${view.image}`), [`${NEW} color=deputies%2Finit.csv%3Aage`, `${OLD} color=deputies%2Finit.csv%3Aage`])
})

test("robots asking for a figure whose legend is drawing share that one drawing", async () => {
  const { legends, drawn } = setUp({ settle: "byHand" })
  const first = legends.of(CURRENT, VIEW, ROBOT)
  const second = legends.of(CURRENT, VIEW, { kind: "linkPreview", client: clientId("192.0.2.2") })
  const legend = aLegend()
  drawn[0]?.finish(legend)
  assert.equal(await first, legend)
  assert.equal(await second, legend)
  assert.equal(drawn.length, 1)
})

test("a robot asking for a figure while another's legend is drawing waits its turn and gets its own", async () => {
  const { legends, drawn } = setUp({ settle: "byHand" })
  const first = legends.of(CURRENT, VIEW, ROBOT)
  const second = legends.of(CURRENT, viewOf("color=deputies%2Finit.csv%3Aage"), { kind: "linkPreview", client: clientId("192.0.2.2") })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(drawn.length, 1)
  drawn[0]?.finish(aLegend())
  await first
  await new Promise(resolve => setImmediate(resolve))
  const legend = aLegend()
  drawn[1]?.finish(legend)
  assert.equal(await second, legend)
})

test("a robot waits for its legend at most the wait, is then described without it, and the late legend serves the next ask", async () => {
  const { legends, drawn } = setUp({ waitMs: 20, settle: "byHand" })
  assert.equal(await legends.of(CURRENT, VIEW, ROBOT), null)
  const legend = aLegend()
  drawn[0]?.finish(legend)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(await legends.of(CURRENT, VIEW, VISITOR), legend)
  assert.equal(drawn.length, 1)
})

test("a legend that cannot be drawn is logged once with its version, leaves no counts, and is drawn again at the next robot's ask", async () => {
  const { legends, drawn, failures } = setUp({ settle: "byHand" })
  const first = legends.of(CURRENT, VIEW, ROBOT)
  const second = legends.of(CURRENT, VIEW, ROBOT)
  drawn[0]?.fail(new Error("deputies/values/group.csv: HTTP 404"))
  assert.equal(await first, null)
  assert.equal(await second, null)
  assert.deepEqual(failures, [`${NEW} deputies/values/group.csv: HTTP 404`])
  assert.equal(await legends.of(CURRENT, VIEW, VISITOR), null)
  const retried = legends.of(CURRENT, VIEW, ROBOT)
  const legend = aLegend()
  drawn[1]?.finish(legend)
  assert.equal(await retried, legend)
})

test("past the number kept, the legend least recently asked for is forgotten", async () => {
  const { legends, drawn } = setUp({ kept: 2 })
  const views = ["color=deputies%2Finit.csv%3Aage", "color=deputies%2Finit.csv%3Asex", "vote=VTANR5L17V242&color=vote"].map(viewOf)
  const [a, b, c] = views
  assert.ok(a && b && c)
  const legendOfA = await legends.of(CURRENT, a, ROBOT)
  await legends.of(CURRENT, b, ROBOT)
  assert.equal(await legends.of(CURRENT, a, VISITOR), legendOfA)
  await legends.of(CURRENT, c, ROBOT)
  assert.equal(await legends.of(CURRENT, a, VISITOR), legendOfA)
  assert.equal(await legends.of(CURRENT, b, VISITOR), null)
  assert.equal(drawn.length, 3)
})
