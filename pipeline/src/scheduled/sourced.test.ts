import assert from "node:assert/strict";
import { test } from "node:test";
import type { Passage } from "./claude.ts";
import { NEWS_SEARCH } from "./newsPrompt.ts";
import { unsourced } from "./sourced.ts";

const SOURCES = NEWS_SEARCH.sources;
const LCP = "https://lcp.fr/actualites/cybersecurite-444844";
const AN = "https://www.assemblee-nationale.fr/dyn/actualites-accueil-hub/examen";
const FACTS = JSON.stringify({ deputies: [{ group: 'Président du groupe "Rassemblement National"', end_reason: "Démission pour cause d’incompatibilité" }] });

const said = (text: string, ...cited: string[]): Passage => ({ text, cited });
const check = (passages: readonly Passage[], searched = true): string | null => unsourced(passages, SOURCES, FACTS, searched);

test("a sentence drawing on a page that does not name its site in that very sentence sets the answer aside, as Claude's answer of 11 November did", () => {
  const answer = [
    said("Ce texte du Gouvernement transpose des directives européennes. "),
    said("La principale, « NIS 2 », vise à assurer un niveau élevé commun de cybersécurité.", LCP),
    said(" Selon LCP, "),
    said("il établit une liste d'entités essentielles et importantes.", LCP),
  ];
  assert.equal(check(answer), "its answer draws on LCP without naming it: « La principale, « NIS 2 », vise à assurer un niveau élevé commun de cybersécurité. »");
  assert.equal(check(answer.slice(2)), null);
  assert.equal(check([said("Ils l'examinent du 9 au 10 novembre.", AN)]), "its answer draws on site de l'Assemblée without naming it: « Ils l'examinent du 9 au 10 novembre. »");
  assert.equal(check([said("D'après le site de l'Assemblée, ils l'examinent du 9 au 10 novembre.", AN)]), null);
});

test("a passage citing a page names it in every sentence it spans, and names every site it cites", () => {
  assert.match(check([said("Selon LCP, il établit une liste. Il entre en vigueur en 2027.", LCP)]) ?? "", /without naming it: « Il entre en vigueur en 2027\. »$/);
  assert.match(check([said("Selon LCP, il établit une liste.", LCP, AN)]) ?? "", /^its answer draws on site de l'Assemblée without naming it/);
  assert.equal(check([said("Selon LCP et le site de l'Assemblée, il établit une liste.", LCP, AN)]), null);
  assert.match(check([said("Selon LCP,\n"), said("il établit une liste.", LCP)]) ?? "", /draws on LCP without naming it: « il établit une liste\. »$/);
  assert.equal(check([said("Il établit une liste ? "), said("Oui ! "), said(" Selon LCP, il entre en vigueur…  ", LCP), said("Fin.")]), null);
  assert.equal(check([said("Adopté."), said(" Selon LCP, il établit une liste.", LCP)]), null);
  assert.equal(check([said("Selon LCP, il établit une liste.\n\nSelon LCP, il entre en vigueur en 2027.", LCP)]), null);
  assert.equal(check([said("Selon LCP, "), said("  ", AN), said("il établit une liste.", LCP)]), null);
});

test("a sentence naming a site it cites nothing from sets the answer aside, as Claude's uncited « d'après le site de l'Assemblée » did", () => {
  assert.equal(check([said("D'après le site de l'Assemblée, elle était sa suppléante.")]), "its answer names site de l'Assemblée without citing it: « D'après le site de l'Assemblée, elle était sa suppléante. »");
  assert.match(check([said("Selon Ouest-France, "), said("elle était sa suppléante.", AN)]) ?? "", /^its answer draws on site de l'Assemblée without naming it/);
  assert.match(check([said("Selon Ouest-France et le site de l'Assemblée, "), said("elle était sa suppléante.", AN)]) ?? "", /^its answer names Ouest-France without citing it/);
  assert.equal(check([said("Selon les données de l'Assemblée et le Sénat, il a démissionné.")]), null);
  assert.match(check([said("Selon LCP, il établit une liste.", LCP), said(" Selon LCP, il entre en vigueur en 2027.")]) ?? "", /^its answer names LCP without citing it: « Selon LCP, il entre en vigueur en 2027\. »$/);
});

test("a cited page counts for the site that holds it, subdomains included, and a page from any other site sets the answer aside", () => {
  assert.equal(check([said("Selon le site de l'Assemblée, adopté.", "https://www2.assemblee-nationale.fr/deputes/fiche/OMC_PA796042")]), null);
  assert.equal(check([said("Selon le site du Sénat, adopté.", "https://senat.fr/x")]), null);
  for (const url of ["https://evilsenat.fr/x", "https://senat.fr.example.org/x", "not a url"]) {
    assert.equal(check([said("Selon le site du Sénat, adopté.", url)]), `its answer cites a page outside the sites searched: ${url}`, url);
  }
});

test("a site is named whatever the case, accents, hyphens or apostrophes, but only as whole words", () => {
  for (const [sentence, cited] of [
    ["selon lcp, adopté.", LCP],
    ["D’après le Site de l’ASSEMBLEE, adopté.", AN],
    ["Selon le site de lʼAssemblée, adopté.", AN],
    ["Selon Ouest France, adopté.", "https://www.ouest-france.fr/a"],
    ["Selon Legifrance, adopté.", "https://www.legifrance.gouv.fr/a"],
    ["Selon vie-publique, adopté.", "https://www.vie-publique.fr/a"],
  ] as const) {
    assert.equal(check([said(sentence, cited)]), null, sentence);
  }
  assert.match(check([said("Selon LCPX, adopté.", LCP)]) ?? "", /draws on LCP without naming it/);
  assert.match(check([said("Selon 2LCP, adopté.", LCP)]) ?? "", /draws on LCP without naming it/);
  assert.equal(check([said("Selon les CLCP, adopté.")]), null);
});

test("once Claude has searched, a sentence citing nothing may quote only words found in the facts, whatever the quotation marks", () => {
  for (const quoted of ["« NIS 2 »", '"NIS 2"', "“NIS 2”"]) {
    assert.equal(check([said(`Le texte transpose la directive ${quoted}.`)]), `its answer quotes « NIS 2 », found neither in the facts nor in a cited page: « Le texte transpose la directive ${quoted}. »`, quoted);
  }
  assert.equal(check([said("Le groupe « rassemblement national » et la « demission pour cause d'incompatibilite ».")]), null);
  assert.equal(check([said("Selon LCP, la directive « NIS 2 ».", LCP)]), null);
  assert.equal(check([said("Le texte transpose la directive « NIS 2 ».")], false), null);
  assert.match(check([said("Adopté. "), said("La directive « NIS 2 » aussi.")]) ?? "", /« La directive « NIS 2 » aussi\. »$/);
  assert.match(check([said("Selon LCP, il établit une liste.", LCP), said(" La directive «NIS 2» aussi.")]) ?? "", /^its answer quotes « NIS 2 », found neither/);
});

test("a long sentence is quoted cut to 120 characters in the reason", () => {
  const long = `Selon LCP, ${"a".repeat(108)}.`;
  assert.equal(check([said(long)]), `its answer names LCP without citing it: « ${long} »`);
  assert.equal(check([said(`${long}a`)]), `its answer names LCP without citing it: « ${long.slice(0, 119)}… »`);
});
