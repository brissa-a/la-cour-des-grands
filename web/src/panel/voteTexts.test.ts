import assert from "node:assert/strict"
import { test } from "node:test"
import { undrawnNotes } from "./voteTexts.ts"

test("each reason voters are not drawn gets its own note, counted value first, and a reason no voter has gets none", () => {
  assert.deepEqual(undrawnNotes({ vacant: 2, unseated: 1, unseatedSuccessor: 0 }), [
    "2 non dessinés · circonscription vacante aujourd'hui, siège inconnu",
    "1 non dessiné · siège pas encore attribué",
  ])
  assert.deepEqual(undrawnNotes({ vacant: 0, unseated: 0, unseatedSuccessor: 1 }), ["1 non dessiné · siège du successeur pas encore attribué"])
  assert.deepEqual(undrawnNotes({ vacant: 0, unseated: 0, unseatedSuccessor: 0 }), [])
})
