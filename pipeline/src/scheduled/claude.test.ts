import assert from "node:assert/strict";
import { test } from "node:test";
import { type JsonRecord, fieldOf, list, parseJson, record } from "../core/json.ts";
import { type Host, type SdkFetch, MAX_CONTINUATIONS, MODEL, NO_USAGE, anthropicKey, claudeWriter, host, textOf } from "./claude.ts";

const KEY = "sk-ant-api03-0123456789abcdefghijABCDEFGHIJ_-xyz";
const PROMPT = { system: "Tu écris une notification.", user: "Faits (JSON) :\n{}", search: null };

function key() {
  const parsed = anthropicKey(KEY);
  assert.ok(parsed !== null);
  return parsed;
}

type Seen = { readonly url: string; readonly authorization: string | null; readonly body: string; readonly signal: AbortSignal };

function answering(answer: () => Response | Promise<Response>): { readonly fetch: SdkFetch; readonly seen: Seen[] } {
  const seen: Seen[] = [];
  const fetch: SdkFetch = async (input, init) => {
    const request = new Request(input, init);
    seen.push({ url: request.url, authorization: request.headers.get("authorization"), body: await request.text(), signal: request.signal });
    return answer();
  };
  return { fetch, seen };
}

const message = (content: readonly object[], stop_reason: string | null = "end_turn", searches: number | null = 0) =>
  Response.json({
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: MODEL,
    content,
    stop_reason,
    stop_sequence: null,
    usage: {
      input_tokens: 10,
      cache_creation_input_tokens: 2,
      cache_read_input_tokens: 3,
      output_tokens: 20,
      ...(searches === null ? {} : { server_tool_use: { web_search_requests: searches, web_fetch_requests: 0 } }),
    },
  });

const SEARCH = {
  maxUses: 2,
  sources: [
    { host: host("assemblee-nationale.fr"), name: "site de l'Assemblée" },
    { host: host("senat.fr"), name: "site du Sénat" },
  ],
} as const;
const ROOMY = { ...SEARCH, maxUses: 10 };
const searched = (query: string, id: string) => [
  { type: "server_tool_use", id, name: "web_search", input: { query } },
  { type: "web_search_tool_result", tool_use_id: id, content: [{ type: "web_search_result", url: "https://www.senat.fr/x.html", title: "Sénat", page_age: null, encrypted_content: "e" }] },
];

const never = new AbortController().signal;

const bodyOf = (request: Seen | undefined): JsonRecord => record(parseJson(request?.body ?? ""), "request body");

test("an Anthropic key is read trimmed from its shape alone, so that an empty or stray value never stands for one", () => {
  assert.equal(anthropicKey(`  ${KEY}\n`), KEY);
  for (const text of [undefined, "", "   ", "sk-ant-", "sk-ant-short", `sk-proj-${KEY.slice(7)}`, `${KEY} extra`, `key=${KEY}`, "tk_0123456789abcdefghij-_ABCDEFG"]) {
    assert.equal(anthropicKey(text), null, String(text));
  }
});

test("a searchable site is given as a bare ASCII host name, as the API takes it, anything else refused", () => {
  for (const name of ["senat.fr", "www2.assemblee-nationale.fr", "legifrance.gouv.fr", "ouest-france.fr", "a1.b2"]) assert.equal(host(name), name);
  // @ts-expect-error a site to search is a Host, made by host() alone
  const unchecked: Host = "senat.fr";
  assert.equal(unchecked, "senat.fr");
  for (const name of ["", "senat", ".senat.fr", "senat.fr.", "https://senat.fr", "senat.fr/x", "Senat.fr", "sénat.fr", " senat.fr", "senat.fr ", "*.senat.fr"]) {
    assert.throws(() => host(name), new RegExp(`^Error: Invalid host name: ${RegExp.escape(name)}$`), name);
  }
});

test("Claude is asked once, with the system prompt and a single user message, the key only in its header", async () => {
  const { fetch, seen } = answering(() => message([{ type: "text", text: "**Texte**" }], "end_turn", null));
  assert.deepEqual(await claudeWriter(key(), fetch)(PROMPT, never), { kind: "text", passages: [{ text: "**Texte**", cited: [] }], usage: { searches: 0, inputTokens: 15, outputTokens: 20 } });
  assert.equal(seen.length, 1);
  const [request] = seen;
  assert.ok(request !== undefined);
  assert.equal(request.url, "https://api.anthropic.com/v1/messages");
  assert.equal(request.authorization, `Bearer ${KEY}`);
  assert.ok(!request.body.includes(KEY));
  assert.deepEqual(JSON.parse(request.body), {
    model: "claude-sonnet-5-5",
    max_tokens: 16000,
    output_config: { effort: "medium" },
    system: PROMPT.system,
    messages: [{ role: "user", content: PROMPT.user }],
  });
});

test("with a search policy Claude may search the web, on those domains only, as many times as allowed, from France, with no code run for it", async () => {
  const { fetch, seen } = answering(() => message([{ type: "text", text: "Texte." }]));
  await claudeWriter(key(), fetch)({ ...PROMPT, search: SEARCH }, never);
  assert.deepEqual(bodyOf(seen[0]).tools, [
    {
      type: "web_search_20260209",
      name: "web_search",
      allowed_callers: ["direct"],
      max_uses: 2,
      allowed_domains: ["assemblee-nationale.fr", "senat.fr"],
      user_location: { type: "approximate", country: "FR", timezone: "Europe/Paris" },
    },
  ]);
});

test("the answer is what follows its last search, each passage with the pages it cites, its thinking and the lines before or between searches left out", async () => {
  const cited = { type: "web_search_result_location", url: "https://www.senat.fr/x.html", title: "Sénat", cited_text: "élu", encrypted_index: "i" };
  const other = { type: "web_search_result_location", url: "https://lcp.fr/y", title: "LCP", cited_text: "dit", encrypted_index: "j" };
  const notWeb = { type: "char_location", cited_text: "x", document_index: 0, document_title: null, start_char_index: 0, end_char_index: 1, file_id: null };
  const { fetch } = answering(() =>
    message(
      [
        { type: "text", text: "Je cherche d'abord. " },
        ...searched("député Var", "srvtoolu_1"),
        { type: "text", text: "Puis encore. " },
        ...searched("projet de loi", "srvtoolu_2"),
        { type: "thinking", thinking: "", signature: "s" },
        { type: "text", text: "Première partie, " },
        { type: "redacted_thinking", data: "r" },
        { type: "text", text: "selon le Sénat", citations: [cited, notWeb, other] },
        { type: "thinking", thinking: "", signature: "t" },
        { type: "text", text: "." },
      ],
      "end_turn",
      2,
    ),
  );
  assert.deepEqual(await claudeWriter(key(), fetch)({ ...PROMPT, search: SEARCH }, never), {
    kind: "text",
    passages: [
      { text: "Première partie, ", cited: [] },
      { text: "selon le Sénat", cited: ["https://www.senat.fr/x.html", "https://lcp.fr/y"] },
      { text: ".", cited: [] },
    ],
    usage: { searches: 2, inputTokens: 15, outputTokens: 20 },
  });
});

test("without any search, the text of an answer is all its text blocks joined, its thinking left out", async () => {
  const { fetch } = answering(() => message([{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text: "Un, " }, { type: "text", text: "deux, " }, { type: "text", text: "trois." }]));
  const written = await claudeWriter(key(), fetch)(PROMPT, never);
  assert.ok(written.kind === "text");
  assert.equal(textOf(written.passages), "Un, deux, trois.");
});

test("a turn the API pauses during its searches is resumed with the same request and all Claude said so far, its usage added up", async () => {
  const answers = [message([{ type: "text", text: "Je cherche. " }, ...searched("député", "srvtoolu_1")], "pause_turn", 1), message([...searched("loi", "srvtoolu_2"), { type: "text", text: "Fini." }], "end_turn", 1)];
  const { fetch, seen } = answering(() => answers.shift() ?? assert.fail("asked once too often"));
  assert.deepEqual(await claudeWriter(key(), fetch)({ ...PROMPT, search: SEARCH }, never), { kind: "text", passages: [{ text: "Fini.", cited: [] }], usage: { searches: 2, inputTokens: 30, outputTokens: 40 } });
  const [first, second] = seen.map(bodyOf);
  assert.deepEqual(second?.tools, first?.tools);
  assert.deepEqual(second?.messages, [
    { role: "user", content: PROMPT.user },
    { role: "assistant", content: [{ type: "text", text: "Je cherche. " }, ...searched("député", "srvtoolu_1")] },
  ]);
});

test("a turn still paused after three resumptions is unfinished, with what it spent", async () => {
  const { fetch, seen } = answering(() => message(searched("député", "srvtoolu_1"), "pause_turn", 1));
  assert.deepEqual(await claudeWriter(key(), fetch)({ ...PROMPT, search: ROOMY }, never), {
    kind: "failed",
    failure: { kind: "unfinished" },
    reason: "stopped on pause_turn after 4 web searches",
    usage: { searches: 1 + MAX_CONTINUATIONS, inputTokens: 15 * (1 + MAX_CONTINUATIONS), outputTokens: 20 * (1 + MAX_CONTINUATIONS) },
  });
  assert.equal(seen.length, 1 + MAX_CONTINUATIONS);
  assert.equal(list(fieldOf(list(bodyOf(seen.at(-1)).messages, "messages")[1], "content"), "content").length, 2 * MAX_CONTINUATIONS);
});

test("a paused turn is not resumed once it has made the searches allowed, each request otherwise allowing as many again", async () => {
  const { fetch, seen } = answering(() => message(searched("député", "srvtoolu_1"), "pause_turn", 1));
  const written = await claudeWriter(key(), fetch)({ ...PROMPT, search: SEARCH }, never);
  assert.deepEqual(written, { kind: "failed", failure: { kind: "unfinished" }, reason: "stopped on pause_turn after 2 web searches", usage: { searches: 2, inputTokens: 30, outputTokens: 40 } });
  assert.equal(seen.length, SEARCH.maxUses);
  assert.deepEqual(seen.map((request) => fieldOf(list(bodyOf(request).tools, "tools")[0], "max_uses")), [2, 2]);
  const twice = answering(() => message(searched("député", "srvtoolu_1"), "pause_turn", 2));
  assert.equal((await claudeWriter(key(), twice.fetch)({ ...PROMPT, search: SEARCH }, never)).kind, "failed");
  assert.equal(twice.seen.length, 1);
});

test("without web search a paused turn is never resumed: one request, unfinished", async () => {
  const { fetch, seen } = answering(() => message([{ type: "text", text: "Un début" }], "pause_turn"));
  assert.deepEqual(await claudeWriter(key(), fetch)(PROMPT, never), { kind: "failed", failure: { kind: "unfinished" }, reason: "stopped on pause_turn after 0 web searches", usage: { searches: 0, inputTokens: 15, outputTokens: 20 } });
  assert.equal(seen.length, 1);
});

test("a resumption that fails keeps what the turn had already spent", async () => {
  const answers = [message(searched("député", "srvtoolu_1"), "pause_turn", 1), Response.json({ type: "error", error: { type: "invalid_request_error", message: "bad" } }, { status: 400 })];
  const { fetch } = answering(() => answers.shift() ?? assert.fail("asked once too often"));
  const written = await claudeWriter(key(), fetch)({ ...PROMPT, search: ROOMY }, never);
  assert.ok(written.kind === "failed");
  assert.deepEqual([written.failure, written.usage], [{ kind: "status", status: 400 }, { searches: 1, inputTokens: 15, outputTokens: 20 }]);
});

test("an answer that Claude did not finish, cut by its token limit or a refusal, is an unfinished failure, not a text", async () => {
  for (const stop of ["max_tokens", "refusal", null]) {
    const { fetch, seen } = answering(() => message([{ type: "text", text: "Un début" }], stop));
    assert.deepEqual(await claudeWriter(key(), fetch)({ ...PROMPT, search: ROOMY }, never), {
      kind: "failed",
      failure: { kind: "unfinished" },
      reason: `stopped on ${String(stop)} after 0 web searches`,
      usage: { searches: 0, inputTokens: 15, outputTokens: 20 },
    });
    assert.equal(seen.length, 1);
  }
});

test("a refused key, an overloaded API or a failed connection is a failure tried once, telling the status apart, whose reason never holds the key, even when the failure quotes it", async () => {
  const refused = answering(() => Response.json({ type: "error", error: { type: "authentication_error", message: `invalid x-api-key ${KEY}` } }, { status: 401 }));
  const denied = await claudeWriter(key(), refused.fetch)(PROMPT, never);
  assert.ok(denied.kind === "failed");
  assert.deepEqual([denied.failure, denied.usage], [{ kind: "status", status: 401 }, NO_USAGE]);
  assert.match(denied.reason, /^401 .*invalid x-api-key \[ANTHROPIC_API_KEY\]/);
  assert.equal(refused.seen.length, 1);
  const overloaded = answering(() => Response.json({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, { status: 529 }));
  const busy = await claudeWriter(key(), overloaded.fetch)(PROMPT, never);
  assert.ok(busy.kind === "failed");
  assert.deepEqual(busy.failure, { kind: "status", status: 529 });
  assert.match(busy.reason, /Overloaded/);
  assert.equal(overloaded.seen.length, 1);
  const unreachable: SdkFetch = () => Promise.reject(new Error(`connect ECONNREFUSED with ${KEY}`));
  const failed = await claudeWriter(key(), unreachable)(PROMPT, never);
  assert.ok(failed.kind === "failed");
  assert.deepEqual(failed.failure, { kind: "unreachable" });
  assert.doesNotMatch(failed.reason, new RegExp(KEY));
});

test("aborting the request stops it where it waits", async () => {
  const signals: AbortSignal[] = [];
  const waiting: SdkFetch = (_, init) =>
    new Promise((_resolve, reject) => {
      const signal = init?.signal ?? assert.fail("a request without a signal");
      signals.push(signal);
      signal.addEventListener("abort", () => reject(new Error("aborted")));
    });
  const controller = new AbortController();
  const asked = claudeWriter(key(), waiting)(PROMPT, controller.signal);
  while (signals.length === 0) await new Promise((tick) => setImmediate(tick));
  controller.abort();
  const written = await asked;
  assert.ok(written.kind === "failed");
  assert.deepEqual(written.failure, { kind: "unreachable" });
  assert.deepEqual(signals.map((s) => s.aborted), [true]);
});
