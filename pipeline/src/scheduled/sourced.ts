import { type Passage, type WebSource, textOf } from "./claude.ts";

// Compared without case, accents, hyphens or typographic apostrophes.
const plain = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’ʼ]/g, "'")
    .replace(/-/g, " ");

const names = (sentence: string, source: WebSource): boolean => new RegExp(`(?<![\\p{L}\\d])${RegExp.escape(plain(source.name))}(?![\\p{L}\\d])`, "u").test(plain(sentence));

function sourceOf(url: string, sources: readonly WebSource[]): WebSource | null {
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    return null;
  }
  return sources.find((source) => hostname === source.host || hostname.endsWith(`.${source.host}`)) ?? null;
}

type Span = { readonly start: number; readonly end: number };
type Sentence = Span & { readonly text: string };
type Cited = Span & { readonly urls: readonly string[] };

// A sentence ends at a line end, or at a full stop, question or exclamation mark followed by a blank.
function sentencesOf(text: string): Sentence[] {
  const ends = [...text.matchAll(/\n|[.!?…](?=\s)/g)].map(({ index }) => index + 1);
  return [...ends, text.length]
    .map((end, i) => ({ start: ends[i - 1] ?? 0, end }))
    .map((span) => ({ ...span, text: text.slice(span.start, span.end) }))
    .filter((sentence) => sentence.text.trim() !== "");
}

function citedSpans(passages: readonly Passage[]): Cited[] {
  let start = 0;
  return passages.flatMap(({ text, cited }) => {
    const span = { start, end: start + text.trimEnd().length, urls: cited };
    start += text.length;
    return cited.length === 0 || text.trim() === "" ? [] : [span];
  });
}

const overlaps = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end;
const excerpt = (sentence: Sentence): string => {
  const trimmed = sentence.text.trim();
  return trimmed.length <= 120 ? trimmed : `${trimmed.slice(0, 119)}…`;
};
const quotedIn = (text: string): string[] => [...text.matchAll(/«\s*([^»]+?)\s*»|"([^"]+)"|“([^”]+)”/g)].map((match) => match[1] ?? match[2] ?? match[3] ?? "");

// What the code can check of Claude's sourcing: every sentence drawing on a page names its source,
// every source named is cited in that very sentence, and once it has searched, no sentence without a source quotes words found neither in the facts nor in what it was shown.
export function unsourced(passages: readonly Passage[], sources: readonly WebSource[], facts: string, searched: boolean): string | null {
  const sentences = sentencesOf(textOf(passages));
  const cited = citedSpans(passages);
  const known = plain(facts);
  for (const span of cited) {
    const used: WebSource[] = [];
    for (const url of span.urls) {
      const source = sourceOf(url, sources);
      if (source === null) return `its answer cites a page outside the sites searched: ${url}`;
      used.push(source);
    }
    for (const sentence of sentences.filter((s) => overlaps(s, span))) {
      const unnamed = used.find((source) => !names(sentence.text, source));
      if (unnamed !== undefined) return `its answer draws on ${unnamed.name} without naming it: « ${excerpt(sentence)} »`;
    }
  }
  for (const sentence of sentences) {
    const within = cited.filter((span) => overlaps(sentence, span));
    for (const source of sources) {
      if (names(sentence.text, source) && !within.some((span) => span.urls.some((url) => sourceOf(url, sources) === source))) return `its answer names ${source.name} without citing it: « ${excerpt(sentence)} »`;
    }
    if (!searched || within.length > 0) continue;
    const unknown = quotedIn(sentence.text).find((quoted) => !known.includes(plain(quoted)));
    if (unknown !== undefined) return `its answer quotes « ${unknown} », found neither in the facts nor in a cited page: « ${excerpt(sentence)} »`;
  }
  return null;
}
