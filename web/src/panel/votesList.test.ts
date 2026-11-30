import assert from "node:assert/strict"
import { test } from "node:test"
import { parseVotes, voteIndex, type Vote, type VoteLabels } from "../votes/votes.ts"
import { clipped, listNote, namedVote, searchLabel, searchStatus, withFound } from "./votesList.ts"

function vote(number: number, major: boolean): Vote {
  const [parsed] = parseVotes([
    {
      vote_id: `VTANR5L17V${number}`,
      number: String(number),
      date: "2026-11-26",
      title: "l'ensemble du projet de loi.",
      kind: "ordinary",
      result: "adopted",
      major: major ? "yes" : "no",
      bill: "",
      file: "deputies/votes/other.csv",
      url: `https://www.assemblee-nationale.fr/dyn/17/scrutins/${number}`,
    },
  ])
  if (parsed === undefined) throw new Error("no vote parsed")
  return parsed
}

test("the vote search is labelled with the number of votes it searches, in French digits, or plainly before the catalog gives it", () => {
  assert.equal(searchLabel(10175), "Chercher parmi les 10\u202f175 votes")
  assert.equal(searchLabel(null), "Chercher un vote")
})

test("the list of major votes says how many it holds, in French digits, and that the newest come first", () => {
  assert.equal(listNote(271), "Les 271 votes majeurs, du plus récent au plus ancien")
  assert.equal(listNote(1271), "Les 1\u202f271 votes majeurs, du plus récent au plus ancien")
})

test("the vote search says nothing while empty, waits for the votes, and says when they failed or matched nothing", () => {
  assert.equal(searchStatus("ready", "", 0), null)
  assert.equal(searchStatus("loading", "  ", 0), null)
  assert.equal(searchStatus("idle", "budget", 0), "Chargement des votes…")
  assert.equal(searchStatus("loading", "budget", 0), "Chargement des votes…")
  assert.equal(searchStatus("failed", "budget", 0), "Les votes n'ont pas pu être chargés.")
  assert.equal(searchStatus("ready", "budget", 0), "Aucun vote ne correspond. Essayez un numéro ou d'autres mots du titre.")
  assert.equal(searchStatus("ready", "budget", 3), null)
})

test("a vote the list of major votes lacks is kept among those already found, the latest first and once, while a major vote is not", () => {
  const first = vote(12, false)
  const second = vote(40, false)
  const found = withFound(withFound([], first), second)
  assert.deepEqual(found, [second, first])
  assert.equal(withFound(found, vote(12, false)), found)
  assert.equal(withFound(found, vote(50, true)), found)
  assert.equal(withFound(found, null), found)
})

test("a vote kept but not shown is named from the catalog, while a shown one is left to the vote header and one the catalog lacks or has not given yet goes unnamed", () => {
  const labels: VoteLabels = {
    kind: { ordinary: "Scrutin ordinaire", solemn: "Scrutin solennel", censure_motion: "Motion de censure" },
    result: { adopted: "Adopté", rejected: "Rejeté" },
  }
  const kept = vote(12, true)
  const catalog = voteIndex([vote(40, true), kept], labels)
  assert.equal(namedVote(kept.id, false, catalog), kept)
  assert.equal(namedVote(kept.id, true, catalog), null)
  assert.equal(namedVote(vote(50, true).id, false, catalog), null)
  assert.equal(namedVote(kept.id, false, null), null)
})

test("a long official title is cut at a word, without its trailing punctuation, and marked as cut, while a short one is kept whole", () => {
  assert.equal(clipped("la motion de censure", 20), "la motion de censure")
  assert.equal(clipped("la motion de censure déposée", 20), "la motion de censure…")
  assert.equal(clipped("la motion de censure déposée", 23), "la motion de censure…")
  assert.equal(clipped("la loi.  Suite du texte", 10), "la loi…")
  assert.equal(clipped("l'article 49, alinéa 2", 14), "l'article 49…")
  assert.equal(clipped("anticonstitutionnellement", 10), "anticonsti…")
  assert.equal(clipped("a".repeat(130)).length, 121)
})
