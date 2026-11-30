import assert from "node:assert/strict"
import { test } from "node:test"
import { isoDate } from "./data/isoDate.ts"
import { sourceLine } from "./footer.ts"

test("the footer dates the data from the catalog, in long French form, and names only the source when the catalog gives no date", () => {
  assert.equal(sourceLine(isoDate("2026-11-29")), "Données de l'Assemblée nationale, à jour le 29 novembre 2026.")
  assert.equal(sourceLine(isoDate("2026-12-01")), "Données de l'Assemblée nationale, à jour le 1ᵉʳ décembre 2026.")
  assert.equal(sourceLine(null), "Données de l'Assemblée nationale.")
})
