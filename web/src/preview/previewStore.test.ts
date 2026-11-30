import assert from "node:assert/strict"
import { afterEach, beforeEach, mock, test } from "node:test"
import { deputyId, type DeputyId } from "../data/deputyId.ts"
import { cardShown, createPreviewStore, type Card, type Geometry, type Hit, type PreviewStore } from "./previewStore.ts"

const OPTIONS = { openSpeedPxPerS: 100, speedWindowMs: 100, holdMs: 200 }

const A = deputyId("PA1")
const B = deputyId("PA2")
const geometry: Geometry = { anchor: { x: 0, y: 0, radius: 1 }, dots: () => [], dotRadius: 1, card: "beside" }
const seat = (id: DeputyId): Hit => ({ id, geometry })
const at = (x: number) => ({ x, y: 0 })

let clock = 0

beforeEach(() => {
  clock = 0
  mock.timers.enable({ apis: ["setTimeout"] })
})

afterEach(() => mock.timers.reset())

function advance(ms: number) {
  clock += ms
  mock.timers.tick(ms)
}

function store() {
  const preview = createPreviewStore(OPTIONS, () => clock)
  const shown = () => {
    const { card } = preview.get()
    return card?.visible ? card.id : null
  }
  return { preview, shown }
}

function settleOn(preview: PreviewStore, id: DeputyId) {
  for (let x = 0; x < 5; x++) {
    preview.hover(at(x), seat(id))
    advance(20)
  }
}

test("a fast sweep only moves the halo, the card opens once the pointer settles", () => {
  const { preview, shown } = store()
  for (let i = 0; i < 30; i++) {
    advance(10)
    preview.hover(at(i * 30), seat(i % 2 ? A : B))
    assert.equal(shown(), null)
  }
  assert.equal(preview.get().target, A)
  advance(99)
  assert.equal(shown(), null)
  advance(1)
  assert.equal(shown(), A)
})

test("moving slowly opens the card without stopping, then the card follows the target, still as a card the pointer brought", () => {
  const { preview, shown } = store()
  settleOn(preview, A)
  assert.equal(shown(), A)
  preview.hover(at(5), seat(B))
  assert.equal(shown(), B)
  assert.equal(preview.get().card?.via, "hover")
})

test("an open card follows up to twice the opening speed, and hides above", () => {
  const { preview, shown } = store()
  settleOn(preview, A)
  preview.hover(at(15), seat(B))
  assert.equal(shown(), B)
  preview.hover(at(22), seat(A))
  assert.equal(shown(), null)
})

test("a quick move to another seat hides the card until the pointer calms down, the fading card keeping its deputy", () => {
  const { preview, shown } = store()
  settleOn(preview, A)
  advance(10)
  preview.hover(at(65), seat(B))
  assert.deepEqual(preview.get(), { target: B, card: { id: A, geometry, visible: false, via: "hover" } })
  advance(99)
  assert.equal(shown(), null)
  advance(1)
  assert.equal(shown(), B)
})

test("leaving a seat holds the card, coming back within the hold keeps it", () => {
  const { preview, shown } = store()
  settleOn(preview, A)
  preview.hover(at(5), null)
  assert.equal(preview.get().target, null)
  advance(150)
  assert.equal(shown(), A)
  preview.hover(at(6), seat(B))
  assert.equal(shown(), B)
  preview.leave()
  advance(200)
  assert.equal(shown(), null)
})

test("coming back onto another seat during the hold follows at once, and the card then stays", () => {
  const { preview, shown } = store()
  settleOn(preview, A)
  preview.leave()
  advance(30)
  preview.hover(at(6), seat(B))
  assert.equal(shown(), B)
  advance(500)
  assert.equal(shown(), B)
})

test("coming back onto the same seat during the hold brings its halo back and keeps its card", () => {
  const { preview, shown } = store()
  settleOn(preview, A)
  preview.hover(at(5), null)
  advance(150)
  preview.hover(at(5), seat(A))
  assert.equal(preview.get().target, A)
  advance(500)
  assert.equal(shown(), A)
})

test("roaming beside the seats during the hold does not prolong it", () => {
  const { preview, shown } = store()
  settleOn(preview, A)
  preview.hover(at(5), null)
  advance(150)
  preview.hover(at(5), null)
  advance(50)
  assert.equal(shown(), null)
})

test("leaving a seat before its card opens drops that card", () => {
  const { preview, shown } = store()
  preview.hover(at(0), seat(B))
  preview.hover(at(0), null)
  advance(500)
  assert.deepEqual([shown(), preview.get().target], [null, null])
})

test("re-entering after the card is gone waits one full window before opening", () => {
  const { preview, shown } = store()
  advance(50)
  settleOn(preview, A)
  preview.leave()
  advance(1000)
  preview.hover(at(500), seat(B))
  assert.equal(shown(), null)
  advance(99)
  assert.equal(shown(), null)
  advance(1)
  assert.equal(shown(), B)
})

test("a dismissed card stays hidden while the pointer stays on its seat", () => {
  const { preview, shown } = store()
  settleOn(preview, A)
  preview.dismiss()
  preview.hover(at(5), seat(A))
  advance(500)
  assert.equal(shown(), null)
  preview.hover(at(6), seat(B))
  assert.equal(shown(), B)
})

test("a gesture ending does not shorten a longer pause", () => {
  const { preview, shown } = store()
  preview.pause(1400)
  preview.gesture(true)
  advance(100)
  preview.gesture(false)
  advance(300)
  preview.hover(at(0), seat(A))
  advance(200)
  assert.equal(shown(), null)
  advance(900)
  preview.hover(at(0), seat(A))
  assert.equal(shown(), A)
})

test("new options apply to the next card", () => {
  const { preview, shown } = store()
  preview.configure({ ...OPTIONS, speedWindowMs: 300 })
  preview.hover(at(0), seat(A))
  advance(200)
  assert.equal(shown(), null)
  advance(100)
  assert.equal(shown(), A)
})

test("a card shown by a tap is marked as tapped, one opened or followed by the pointer as hovered, and putting it away keeps its mark", () => {
  const { preview, shown } = store()
  settleOn(preview, B)
  assert.equal(preview.get().card?.via, "hover")
  preview.show(A, geometry)
  assert.equal(shown(), A)
  assert.equal(preview.get().card?.via, "tap")
  preview.show(A, null)
  preview.dismiss()
  assert.deepEqual(preview.get().card, { id: A, geometry: null, visible: false, via: "tap" })
})

test("a tapped card stays on its deputy while the pointer crosses other seats or leaves the figure, so its buttons can be reached", () => {
  const { preview, shown } = store()
  preview.show(A, geometry)
  settleOn(preview, B)
  preview.hover(at(9), null)
  preview.leave()
  advance(1000)
  assert.equal(shown(), A)
  assert.deepEqual(preview.get(), { target: A, card: { id: A, geometry, visible: true, via: "tap" } })
})

test("once a tapped card is put away, the pointer opens and follows cards again", () => {
  const { preview, shown } = store()
  preview.show(A, geometry)
  preview.dismiss()
  settleOn(preview, B)
  assert.equal(shown(), B)
  assert.equal(preview.get().card?.via, "hover")
})

test("a card is shown only while visible, placed on the figure, and not for the deputy whose sheet is open", () => {
  const card: Card = { id: A, geometry, visible: true, via: "tap" }
  assert.equal(cardShown(card, null), true)
  assert.equal(cardShown(card, B), true)
  assert.equal(cardShown(card, A), false)
  assert.equal(cardShown({ ...card, visible: false }, null), false)
  assert.equal(cardShown({ ...card, geometry: null }, null), false)
  assert.equal(cardShown(null, null), false)
})

test("a new store has no halo and no card", () => {
  assert.deepEqual(store().preview.get(), { target: null, card: null })
})

test("a store given no clock keeps time with the page's clock", () => {
  const preview = createPreviewStore(OPTIONS)
  preview.pause(60_000)
  for (let x = 0; x < 5; x++) preview.hover(at(x), seat(A))
  mock.timers.tick(1000)
  assert.deepEqual(preview.get(), { target: null, card: null })
})

test("listeners hear each change until they unsubscribe, and nothing while the pointer moves without changing what is shown", () => {
  const { preview } = store()
  let heard = 0
  const unsubscribe = preview.subscribe(() => heard++)
  preview.hover(at(0), seat(A))
  advance(10)
  preview.hover(at(1), seat(A))
  assert.equal(heard, 1)
  advance(90)
  assert.equal(heard, 2)
  preview.hover(at(2), seat(A))
  preview.hover(at(3), seat(A))
  assert.equal(heard, 2)
  preview.dismiss()
  assert.equal(heard, 3)
  preview.hover(at(4), null)
  advance(500)
  preview.hover(at(4), null)
  assert.equal(heard, 4)
  unsubscribe()
  settleOn(preview, B)
  assert.equal(heard, 4)
})

test("a card dismissed during the hold is left alone when the hold ends", () => {
  const { preview } = store()
  settleOn(preview, A)
  preview.hover(at(5), null)
  preview.dismiss()
  let heard = 0
  preview.subscribe(() => heard++)
  advance(500)
  assert.equal(heard, 0)
})

test("a zoom or pan gesture hides the card and the halo at once, drops a card about to open, and the card keeps its deputy as it fades", () => {
  const { preview, shown } = store()
  settleOn(preview, A)
  preview.gesture(true)
  assert.deepEqual(preview.get(), { target: null, card: { id: A, geometry, visible: false, via: "hover" } })
  preview.gesture(false)
  advance(200)
  preview.hover(at(500), seat(B))
  preview.gesture(true)
  advance(500)
  assert.equal(shown(), null)
})

test("a gesture before any card leaves no card", () => {
  const { preview } = store()
  preview.gesture(true)
  assert.deepEqual(preview.get(), { target: null, card: null })
})

test("the pointer is ignored during a gesture and for 150 ms after it ends", () => {
  const { preview, shown } = store()
  preview.gesture(true)
  settleOn(preview, A)
  assert.deepEqual(preview.get(), { target: null, card: null })
  preview.gesture(false)
  advance(140)
  preview.hover(at(0), seat(A))
  assert.equal(preview.get().target, null)
  advance(10)
  settleOn(preview, A)
  assert.equal(shown(), A)
})

test("a pause hides the card shown and the halo", () => {
  const { preview, shown } = store()
  settleOn(preview, A)
  preview.pause(500)
  assert.deepEqual([shown(), preview.get().target], [null, null])
})

test("lighting a halo from outside the figure hides the card, keeping its deputy, and drops a card about to open", () => {
  const { preview, shown } = store()
  preview.halo(B)
  assert.deepEqual(preview.get(), { target: B, card: null })
  settleOn(preview, A)
  preview.halo(B)
  assert.deepEqual(preview.get(), { target: B, card: { id: A, geometry, visible: false, via: "hover" } })
  preview.hover(at(500), seat(A))
  preview.halo(null)
  advance(500)
  assert.deepEqual([shown(), preview.get().target], [null, null])
})

test("a tap drops a card the pointer was about to open", () => {
  const { preview } = store()
  preview.hover(at(0), seat(B))
  preview.show(A, geometry)
  advance(500)
  assert.deepEqual(preview.get(), { target: A, card: { id: A, geometry, visible: true, via: "tap" } })
})

test("dismissing when no card is shown does nothing, and does not keep the pointer off that deputy", () => {
  const { preview, shown } = store()
  preview.dismiss()
  assert.deepEqual(preview.get(), { target: null, card: null })
  settleOn(preview, A)
  preview.leave()
  advance(500)
  preview.dismiss()
  advance(1000)
  settleOn(preview, A)
  assert.equal(shown(), A)
})
