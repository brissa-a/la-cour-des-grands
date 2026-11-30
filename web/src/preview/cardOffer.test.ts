import assert from "node:assert/strict"
import { test } from "node:test"
import { cardOffer, type Opens } from "./cardOffer.ts"

const onStep = () => {}

export const impossibleOpenings: readonly Opens[] = [
  // @ts-expect-error a card that opens the deputy sheet steps to the neighbours
  { kind: "panel" },
  // @ts-expect-error the embed's card opens the full site and has no neighbours to step to
  { kind: "site", onStep: () => {} },
]

test("a tapped card in the explorer offers its arrows around « Voir la fiche › », whether the hint was asked or not", () => {
  for (const hint of [true, false]) assert.deepEqual(cardOffer("tap", hint, { kind: "panel", onStep }), { kind: "steps", text: "Voir la fiche ›", onStep })
})

test("a tapped card in the embed offers only its way to the site, without arrows", () => {
  for (const hint of [true, false]) assert.deepEqual(cardOffer("tap", hint, { kind: "site" }), { kind: "site", text: "Voir sa fiche sur le site ↗" })
})

test("a card the pointer brought offers no button, and says where a click goes only when the hint is asked", () => {
  assert.deepEqual(cardOffer("hover", true, { kind: "panel", onStep }), { kind: "hint", text: "Cliquer pour ouvrir la fiche" })
  assert.deepEqual(cardOffer("hover", true, { kind: "site" }), { kind: "hint", text: "Cliquer pour voir sa fiche sur le site ↗" })
  assert.equal(cardOffer("hover", false, { kind: "panel", onStep }), null)
  assert.equal(cardOffer("hover", false, { kind: "site" }), null)
})
