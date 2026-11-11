import Anthropic from "@anthropic-ai/sdk";
import { reasonOf } from "../publication/publish.ts";

export const MODEL = "claude-sonnet-5-5";
// Thinking included, between searches too: a body of 4,095 bytes is some 1,500 tokens.
const MAX_TOKENS = 16_000;
// The API pauses a long turn of server-side searches; each pause is resumed this many times at most.
export const MAX_CONTINUATIONS = 3;

export type AnthropicKey = string & { readonly __brand: "AnthropicKey" };

const KEY = /^sk-ant-[-_A-Za-z0-9]{20,}$/;

export function anthropicKey(text: string | undefined): AnthropicKey | null {
  const key = text?.trim() ?? "";
  if (!KEY.test(key)) return null;
  // oxlint-disable-next-line typescript/consistent-type-assertions -- brand constructor: the shape of an Anthropic API key, so that an empty or stray value never stands for one
  return key as AnthropicKey;
}

// Domains as the API takes them: bare ASCII host names, subdomains included.
export type Search = { readonly maxUses: number; readonly domains: readonly string[] };

export type Prompt = { readonly system: string; readonly user: string; readonly search: Search | null };

export type Failure = { readonly kind: "status"; readonly status: number } | { readonly kind: "unreachable" } | { readonly kind: "unfinished" };

export type Usage = { readonly searches: number; readonly inputTokens: number; readonly outputTokens: number };

// A failure's reason never holds the key.
export type Written =
  | { readonly kind: "text"; readonly text: string; readonly usage: Usage }
  | { readonly kind: "failed"; readonly failure: Failure; readonly reason: string };

export type Writer = (prompt: Prompt, signal: AbortSignal) => Promise<Written>;

export type SdkFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

const failureOf = (error: unknown): Failure =>
  error instanceof Anthropic.APIError && typeof error.status === "number" ? { kind: "status", status: error.status } : { kind: "unreachable" };

const searchTool = ({ maxUses, domains }: Search): Anthropic.WebSearchTool20260209 => ({
  type: "web_search_20260209",
  name: "web_search",
  allowed_callers: ["direct"],
  max_uses: maxUses,
  allowed_domains: [...domains],
  user_location: { type: "approximate", country: "FR", timezone: "Europe/Paris" },
});

// What comes after the last search: Claude's lines before or between searches are not the answer.
function answerOf(content: readonly Anthropic.ContentBlock[]): string {
  const lastTool = content.findLastIndex((block) => block.type !== "text" && block.type !== "thinking" && block.type !== "redacted_thinking");
  return content
    .slice(lastTool + 1)
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
}

const added = (usage: Usage, { usage: more }: Anthropic.Message): Usage => ({
  searches: usage.searches + (more.server_tool_use?.web_search_requests ?? 0),
  inputTokens: usage.inputTokens + more.input_tokens + (more.cache_creation_input_tokens ?? 0) + (more.cache_read_input_tokens ?? 0),
  outputTokens: usage.outputTokens + more.output_tokens,
});

export function claudeWriter(key: AnthropicKey, fetch?: SdkFetch): Writer {
  const client = new Anthropic({ apiKey: key, maxRetries: 0, fetch });
  const withoutKey = (text: string): string => text.replaceAll(key, "[ANTHROPIC_API_KEY]");
  return async ({ system, user, search }, signal) => {
    const tools = search === null ? [] : [searchTool(search)];
    const question: Anthropic.MessageParam = { role: "user", content: user };
    let content: Anthropic.ContentBlock[] = [];
    let usage: Usage = { searches: 0, inputTokens: 0, outputTokens: 0 };
    for (let continuation = 0; ; continuation++) {
      let message: Anthropic.Message;
      try {
        message = await client.messages.create(
          {
            model: MODEL,
            max_tokens: MAX_TOKENS,
            output_config: { effort: "medium" },
            system,
            ...(tools.length === 0 ? {} : { tools }),
            messages: content.length === 0 ? [question] : [question, { role: "assistant", content }],
          },
          { signal },
        );
      } catch (error) {
        return { kind: "failed", failure: failureOf(error), reason: withoutKey(reasonOf(error)) };
      }
      content = [...content, ...message.content];
      usage = added(usage, message);
      if (message.stop_reason === "pause_turn" && continuation < MAX_CONTINUATIONS) continue;
      if (message.stop_reason !== "end_turn") return { kind: "failed", failure: { kind: "unfinished" }, reason: `stopped on ${String(message.stop_reason)}` };
      return { kind: "text", text: answerOf(content), usage };
    }
  };
}
