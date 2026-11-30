import assert from "node:assert/strict"
import { test } from "node:test"
import { aboveStage, fieldButton, placeholderOf, resultsShown, searchesVotes, searchLabel, type OpenSheet, type SearchPlace } from "./place.ts"

test("the floating search offers deputies, communes and addresses, and the phone's keeps its old text with votes", () => {
  assert.equal(placeholderOf("floating", true), "Député, commune ou adresse")
  assert.equal(placeholderOf("floating", false), "Député ou commune")
  assert.equal(placeholderOf("phone", true), "Député, adresse ou scrutin…")
  assert.equal(placeholderOf("phone", false), "Député, commune ou scrutin…")
})

test("the floating search drops its results only once something is typed, the phone's as soon as it has the focus", () => {
  assert.equal(resultsShown("floating", true, "dupon"), true)
  assert.equal(resultsShown("floating", true, ""), false)
  assert.equal(resultsShown("floating", true, "   "), false)
  assert.equal(resultsShown("floating", false, "dupon"), false)
  assert.equal(resultsShown("phone", true, ""), true)
  assert.equal(resultsShown("phone", false, "dupon"), false)
})

const close = () => {}
const floating = (sheet: OpenSheet | null): SearchPlace => ({ kind: "floating", sheet })

test("joined to an open sheet, the search's button closes the sheet and names its deputy, whatever is typed", () => {
  const sheet = { name: "Stella Dupont", onClose: close }
  assert.deepEqual(fieldButton(floating(sheet), ""), { kind: "close", label: "Fermer la fiche de Stella Dupont", onClose: close })
  assert.deepEqual(fieldButton(floating(sheet), "dupon"), { kind: "close", label: "Fermer la fiche de Stella Dupont", onClose: close })
})

test("floating alone, the search offers to clear what is typed, and nothing while empty", () => {
  assert.deepEqual(fieldButton(floating(null), "dupon"), { kind: "clear" })
  assert.deepEqual(fieldButton(floating(null), " "), { kind: "clear" })
  assert.equal(fieldButton(floating(null), ""), null)
})

test("the phone's search keeps no button of its own", () => {
  assert.equal(fieldButton({ kind: "phone", inert: false }, "dupon"), null)
})

test("only the floating search with no sheet open stands over the stage, for the block and the open menus to keep clear of", () => {
  assert.equal(aboveStage(floating(null)), true)
  assert.equal(aboveStage(floating({ name: "Stella Dupont", onClose: close })), false)
  assert.equal(aboveStage({ kind: "phone", inert: false }), false)
})

export const impossible: readonly SearchPlace[] = [
  // @ts-expect-error the floating search made inert
  { kind: "floating", sheet: null, inert: true },
  // @ts-expect-error the phone's search joined to its sheet, which has its own close button
  { kind: "phone", inert: false, sheet: { name: "Stella Dupont", onClose: close } },
  // @ts-expect-error a floating search that does not say whether a sheet is open
  { kind: "floating" },
]

test("on the computer the floating search no longer finds votes, which have their own panel, while the phone's still does", () => {
  assert.equal(searchesVotes("floating"), false)
  assert.equal(searchesVotes("phone"), true)
})

test("the search field is named for what it finds: votes only on the phone, addresses only when they can be looked up", () => {
  assert.equal(searchLabel("floating", true), "Rechercher un député, une commune ou une adresse")
  assert.equal(searchLabel("floating", false), "Rechercher un député ou une commune")
  assert.equal(searchLabel("phone", true), "Rechercher un député, une adresse ou un scrutin")
  assert.equal(searchLabel("phone", false), "Rechercher un député, une commune ou un scrutin")
})
