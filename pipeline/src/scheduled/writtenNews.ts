import type { IsoDate } from "../core/types.ts";
import { reasonOf } from "../publication/publish.ts";
import { type Failure, NO_USAGE, type Prompt, type Search, type Usage, type Writer, type Written, textOf } from "./claude.ts";
import { type Context, type Dossier, type DossierRef, NO_CONTEXT, tookOverAsSubstitute } from "./context.ts";
import { type BulkScope, type Changes, type DeputyChange, type Member, type NewVote, newsOf } from "./news.ts";
import { NEWS_SEARCH, newsPrompt } from "./newsPrompt.ts";
import { MAX_BODY_BYTES, type Notification } from "./ntfy.ts";
import { unsourced } from "./sourced.ts";

export const BY_CLAUDE = "Rédigé par Claude à partir des données de l'Assemblée.";
export const BY_CLAUDE_SEARCHING = "Rédigé par Claude à partir des données de l'Assemblée et d'une recherche web.";
// Searches included, each taking several seconds.
export const NEWS_DEADLINE_MS = 180_000;
// Some 15,000 tokens before any search: a few cents.
export const MAX_FACTS_BYTES = 50_000;

export type SetAside =
  | { readonly kind: "no-key" }
  | { readonly kind: "too-many-facts" }
  | { readonly kind: "failed"; readonly failure: Failure }
  | { readonly kind: "late" }
  | { readonly kind: "unusable" }
  | { readonly kind: "crashed" };

function statusCause(status: number): string {
  switch (status) {
    case 401:
    case 403:
      return "clé refusée";
    case 402:
      return "problème de facturation";
    case 429:
      return "trop de demandes";
    default:
      return `erreur HTTP ${status}`;
  }
}

function failureCause(failure: Failure): string {
  switch (failure.kind) {
    case "status":
      return statusCause(failure.status);
    case "unreachable":
      return "API injoignable";
    case "unfinished":
      return "réponse inachevée";
  }
}

export function causeOf(setAside: SetAside): string {
  switch (setAside.kind) {
    case "no-key":
      return "pas de clé";
    case "too-many-facts":
      return "trop de nouveautés";
    case "failed":
      return failureCause(setAside.failure);
    case "late":
      return "pas de réponse à temps";
    case "unusable":
      return "réponse inutilisable";
    case "crashed":
      return "erreur inattendue";
  }
}

export const automaticLine = (setAside: SetAside): string => `Résumé automatique à partir des données de l'Assemblée, sans Claude : ${causeOf(setAside)}.`;

const signature = (line: string): string => `\n\n_${line}_`;

type Counted = {
  readonly bill: string | null;
  readonly scope: BulkScope;
  readonly adopted: number;
  readonly rejected: number;
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly dossier?: DossierRef;
};

const dossierOfVote = (vote: NewVote, context: Context): DossierRef | null => context.votes.get(vote.id)?.dossier ?? null;

// Articles, amendments and other votes counted by text; the votes on a whole text, censures, solemn votes and motions kept whole.
export function countedFacts({ votes, deputies }: Changes, context: Context = NO_CONTEXT) {
  const counted = new Map<string, Counted>();
  for (const vote of votes) {
    if ("tally" in vote) continue;
    const key = JSON.stringify([vote.bill, vote.scope]);
    const adopted = vote.result === "adopted" ? 1 : 0;
    const dossier = dossierOfVote(vote, context);
    const seen = counted.get(key);
    const first: Counted = { bill: vote.bill, scope: vote.scope, adopted, rejected: 1 - adopted, from: vote.date, to: vote.date };
    counted.set(
      key,
      seen === undefined
        ? dossier === null ? first : { ...first, dossier }
        : { ...seen, adopted: seen.adopted + adopted, rejected: seen.rejected + 1 - adopted, from: vote.date < seen.from ? vote.date : seen.from, to: vote.date > seen.to ? vote.date : seen.to },
    );
  }
  return { votes: votes.filter((vote) => "tally" in vote), counted: [...counted.values()], deputies };
}

function arriving(member: Member, context: Context) {
  const term = context.terms.get(member.id);
  return term === undefined ? member : { ...member, took_office: term.tookOffice, start_cause: term.startCause };
}

function leaving(member: Member, context: Context) {
  const term = context.terms.get(member.id);
  return term?.leftOffice == null ? member : { ...member, left_office: term.leftOffice, end_reason: term.endReason };
}

function deputyFacts(change: DeputyChange, context: Context) {
  switch (change.kind) {
    case "replacement": {
      const [arrivedTerm, leftTerm] = [context.terms.get(change.arrived.id), context.terms.get(change.left.id)];
      const because = arrivedTerm?.predecessor ?? null;
      const facts = { ...change, arrived: arriving(change.arrived, context), left: leaving(change.left, context), ...(because === null ? {} : { left_because: because }) };
      return arrivedTerm === undefined || leftTerm === undefined ? facts : { ...facts, substitute: tookOverAsSubstitute(change.arrived.id, arrivedTerm, leftTerm) };
    }
    case "arrival":
      return { ...change, deputy: arriving(change.deputy, context) };
    case "departure":
      return { ...change, deputy: leaving(change.deputy, context) };
    case "group":
      return change;
  }
}

function voteFacts(vote: NewVote, context: Context) {
  const known = context.votes.get(vote.id);
  if (known === undefined) return vote;
  const requested = known.requestedBy.length === 0 ? {} : { requested_by: known.requestedBy };
  return { ...vote, ...requested, ...(known.dossier === null ? {} : { dossier: known.dossier }) };
}

const dossierFacts = (id: DossierRef, { title, procedure, initiatedBy, accelerated, readings }: Dossier) => ({
  id,
  title,
  procedure,
  initiated_by: initiatedBy,
  accelerated,
  readings: readings.map(({ chamber, stage, decision, decidedOn, lastStepOn }) => ({ chamber, stage, decision, decided_on: decidedOn, last_step_on: lastStepOn })),
});

// The changes as published, with what the Assembly's open data says of them where it says something.
function withContext<F extends { readonly votes: readonly NewVote[]; readonly deputies: readonly DeputyChange[] }>(facts: F, all: readonly NewVote[], context: Context) {
  const refs = new Set(all.flatMap((vote) => dossierOfVote(vote, context) ?? []));
  const dossiers = [...refs].flatMap((ref) => {
    const dossier = context.dossiers.get(ref);
    return dossier === undefined ? [] : [dossierFacts(ref, dossier)];
  });
  return {
    ...facts,
    votes: facts.votes.map((vote) => voteFacts(vote, context)),
    deputies: facts.deputies.map((change) => deputyFacts(change, context)),
    ...(dossiers.length === 0 ? {} : { dossiers }),
  };
}

// The facts in full while they stay small, else counted, else none: what Claude is sent stays bounded.
export function factsOf(changes: Changes, context: Context = NO_CONTEXT): string | null {
  for (const facts of [withContext(changes, changes.votes, context), withContext(countedFacts(changes, context), changes.votes, context)]) {
    const json = JSON.stringify(facts);
    if (Buffer.byteLength(json) <= MAX_FACTS_BYTES) return json;
  }
  return null;
}

export function promptOf(facts: string, automatic: Notification, search: Search | null): Prompt {
  return {
    system: newsPrompt(search),
    user: `Faits (JSON) :\n${facts}\n\nTitre déjà affiché : ${automatic.title}\n\nVersion automatique :\n${automatic.body}`,
    search,
  };
}

export type Checked = { readonly kind: "accepted"; readonly body: string } | { readonly kind: "refused"; readonly reason: string };

// What a phone would fetch, follow or render unseen, or what would swallow the signature.
const FORBIDDEN: readonly (readonly [RegExp, string])[] = [
  [/\]\(/, "a link or an image"],
  [/</, "HTML"],
  [/```|~~~/, "a code block"],
  [/:\/\//, "a web address"],
  [/[\p{L}\d-]\.[a-z]{2,6}(?![\p{L}\d])/u, "a site's name"],
  [/\p{Cf}/u, "an invisible formatting character"],
];

// Claude's answer is untrusted: whatever it holds, the body sent is well-formed text within ntfy's limit, signed, or none.
export function signedByClaude(answer: string, searched = false): Checked {
  if (!answer.isWellFormed()) return { kind: "refused", reason: "its answer is not well-formed text" };
  const text = answer
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n\t]/gu, "")
    .trim();
  if (text === "") return { kind: "refused", reason: "its answer is empty" };
  const forbidden = FORBIDDEN.find(([pattern]) => pattern.test(text));
  if (forbidden !== undefined) return { kind: "refused", reason: `its answer holds ${forbidden[1]}` };
  const body = text + signature(searched ? BY_CLAUDE_SEARCHING : BY_CLAUDE);
  const bytes = Buffer.byteLength(body);
  return bytes > MAX_BODY_BYTES ? { kind: "refused", reason: `its answer takes ${bytes} bytes signed, over ${MAX_BODY_BYTES}` } : { kind: "accepted", body };
}

function withinDeadline<T>(work: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T | "late"> {
  const controller = new AbortController();
  return new Promise<T | "late">((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      resolve("late");
    }, ms);
    work(controller.signal)
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}

type Outcome = ({ readonly kind: "accepted"; readonly body: string } | { readonly kind: "set-aside"; readonly setAside: SetAside; readonly reason: string }) & { readonly usage: Usage };

const setAside = (kind: SetAside, reason: string, usage: Usage = NO_USAGE): Outcome => ({ kind: "set-aside", setAside: kind, reason, usage });

// The second request carries no web_search tool: only the first one searches.
const spentOnBoth = (first: Usage, second: Usage): Usage => ({ searches: first.searches, inputTokens: first.inputTokens + second.inputTokens, outputTokens: first.outputTokens + second.outputTokens });

function outcomeOf(written: Written, facts: string, search: Search | null): Outcome {
  if (written.kind === "failed") return setAside({ kind: "failed", failure: written.failure }, written.reason, written.usage);
  const searched = written.usage.searches > 0;
  const signed = signedByClaude(textOf(written.passages), searched);
  if (signed.kind === "refused") return setAside({ kind: "unusable" }, signed.reason, written.usage);
  // Without search, a site Claude names can only come from its memory: the names stay forbidden uncited.
  const flaw = unsourced(written.passages, (search ?? NEWS_SEARCH).sources, facts, searched);
  return flaw === null ? { ...signed, usage: written.usage } : setAside({ kind: "unusable" }, flaw, written.usage);
}

// Asked again without searching when searching may be the cause: a request refused as invalid, a turn left unfinished, an answer from searches unusable.
const worthAskingWithoutSearch = (outcome: Outcome): outcome is Extract<Outcome, { readonly kind: "set-aside" }> =>
  outcome.kind === "set-aside" &&
  ((outcome.setAside.kind === "unusable" && outcome.usage.searches > 0) ||
    (outcome.setAside.kind === "failed" && (outcome.setAside.failure.kind === "unfinished" || (outcome.setAside.failure.kind === "status" && outcome.setAside.failure.status === 400))));

type Asked = { readonly writer: Writer; readonly deadlineMs: number; readonly context: Context; readonly search: Search | null; readonly log: (line: string) => void };

async function claudeOutcome(changes: Changes, automatic: Notification, { writer, deadlineMs, context, search, log }: Asked): Promise<Outcome> {
  const facts = factsOf(changes, context);
  if (facts === null) return setAside({ kind: "too-many-facts" }, `the facts take over ${MAX_FACTS_BYTES} bytes, even counted`);
  let outcome: Outcome | "late";
  try {
    outcome = await withinDeadline(async (signal) => {
      const first = outcomeOf(await writer(promptOf(facts, automatic, search), signal), facts, search);
      if (search === null || !worthAskingWithoutSearch(first)) return first;
      log(`News asked again without web search: ${first.reason}`);
      const second = outcomeOf(await writer(promptOf(facts, automatic, null), signal), facts, null);
      return { ...second, usage: spentOnBoth(first.usage, second.usage) };
    }, deadlineMs);
  } catch (error) {
    return setAside({ kind: "crashed" }, reasonOf(error));
  }
  return outcome === "late" ? setAside({ kind: "late" }, `gave no answer within ${deadlineMs / 1000} s`) : outcome;
}

const spent = ({ searches, inputTokens, outputTokens }: Usage): string =>
  `${searches} web ${searches === 1 ? "search" : "searches"}, ${inputTokens} input and ${outputTokens} output tokens`;

export type NewsDeps = {
  readonly writer: Writer | null;
  readonly log: (line: string) => void;
  readonly deadlineMs?: number;
  readonly context?: Context;
  readonly search: Search | null;
};

// Written by Claude from the computed changes alone; the automatic text stands in, saying why, whenever Claude's cannot be sent.
export async function writtenNews(
  changes: Changes,
  { writer, log, deadlineMs = NEWS_DEADLINE_MS, context = NO_CONTEXT, search }: NewsDeps,
): Promise<Notification | null> {
  const automatic = newsOf(changes);
  if (automatic === null) return null;
  const outcome = writer === null ? setAside({ kind: "no-key" }, "no ANTHROPIC_API_KEY") : await claudeOutcome(changes, automatic, { writer, deadlineMs, context, search, log });
  if (outcome.kind === "accepted") {
    log(`News written by Claude: ${spent(outcome.usage)}`);
    return { ...automatic, body: outcome.body };
  }
  log(`News written automatically, Claude's set aside: ${outcome.reason}${outcome.usage.inputTokens === 0 ? "" : ` (Claude used ${spent(outcome.usage)})`}`);
  const line = signature(automaticLine(outcome.setAside));
  const fallback = newsOf(changes, MAX_BODY_BYTES - Buffer.byteLength(line)) ?? automatic;
  return { ...fallback, body: fallback.body + line };
}
