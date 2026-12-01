import assert from "node:assert/strict"
import { test } from "node:test"
import { deputyId } from "../data/deputyId.ts"
import { aboveStage, fieldButton, placeholderOf, resultsShown, searchesVotes, searchLabel, seeOnFigure, type OpenSheet, type SearchPlace } from "./place.ts"

test("the floating search offers deputies, communes and addresses, and the phone's sheet votes too", () => {
  assert.equal(placeholderOf("floating", true), "Député, commune ou adresse")
  assert.equal(placeholderOf("floating", false), "Député ou commune")
  assert.equal(placeholderOf("phone", true), "Député, commune, adresse ou vote")
  assert.equal(placeholderOf("phone", false), "Député, commune ou vote")
})

test("the search shows its results only while it has the focus and something is typed", () => {
  assert.equal(resultsShown(true, "dupon"), true)
  assert.equal(resultsShown(true, ""), false)
  assert.equal(resultsShown(true, "   "), false)
  assert.equal(resultsShown(false, "dupon"), false)
})

const close = () => {}
const floating = (sheet: OpenSheet | null): SearchPlace => ({ kind: "floating", sheet })
const A = deputyId("PA1")
const B = deputyId("PA2")
const GONE = deputyId("PA3")
const see = () => {}
const phone: SearchPlace = { kind: "phone", figure: { drawn: id => id !== GONE, onSee: see } }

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

test("the phone's search offers to clear what is typed, and nothing while empty", () => {
  assert.deepEqual(fieldButton(phone, "dupon"), { kind: "clear" })
  assert.equal(fieldButton(phone, ""), null)
})

test("only the floating search with no sheet open stands over the stage, for the block and the open menus to keep clear of", () => {
  assert.equal(aboveStage(floating(null)), true)
  assert.equal(aboveStage(floating({ name: "Stella Dupont", onClose: close })), false)
  assert.equal(aboveStage(phone), false)
})

export const impossible: readonly SearchPlace[] = [
  // @ts-expect-error the phone's search joined to a deputy sheet, which has its own close button
  { kind: "phone", figure: { drawn: () => true, onSee: see }, sheet: { name: "Stella Dupont", onClose: close } },
  // @ts-expect-error the phone's search without the figure its sheet hides
  { kind: "phone" },
  // @ts-expect-error a floating search that does not say whether a sheet is open
  { kind: "floating" },
]

test("on the computer the floating search does not find votes, which have their own panel, while the phone's does", () => {
  assert.equal(searchesVotes("floating"), false)
  assert.equal(searchesVotes("phone"), true)
})

test("the search field is named for what it finds: votes only on the phone, addresses only when they can be looked up", () => {
  assert.equal(searchLabel("floating", true), "Rechercher un député, une commune ou une adresse")
  assert.equal(searchLabel("floating", false), "Rechercher un député ou une commune")
  assert.equal(searchLabel("phone", true), "Rechercher un député, une commune, une adresse ou un vote")
  assert.equal(searchLabel("phone", false), "Rechercher un député, une commune ou un vote")
})

test("on the phone the search offers to show on the figure the deputies it lights there, naming one or counting several", () => {
  assert.deepEqual(seeOnFigure(phone, [A]), { label: "Voir ce député sur la figure ↑", onSee: see })
  assert.deepEqual(seeOnFigure(phone, [A, B]), { label: "Voir les 2 sur la figure ↑", onSee: see })
})

test("the offer counts only the deputies drawn on the figure, and is not made when none of them is", () => {
  assert.deepEqual(seeOnFigure(phone, [A, GONE]), { label: "Voir ce député sur la figure ↑", onSee: see })
  assert.equal(seeOnFigure(phone, [GONE]), null)
  assert.equal(seeOnFigure(phone, []), null)
})

test("the floating search, beside the figure, never offers to show it", () => {
  assert.equal(seeOnFigure(floating(null), [A, B]), null)
})
