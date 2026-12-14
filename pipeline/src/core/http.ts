import { reasonOf } from "../publication/publish.ts";

const BACKOFF_MS = [5_000, 20_000, 60_000] as const;
const ATTEMPTS = BACKOFF_MS.length + 1;
const RESPONSE_TIMEOUT_MS = 30_000;
const IDLE_BODY_TIMEOUT_MS = 60_000;
const RETRY_AFTER_CAP_MS = 120_000;

export type Clock = {
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly alarm: (ms: number, ring: () => void) => () => void;
};

export type Http = {
  readonly fetch: (url: string, init: { readonly signal: AbortSignal }) => Promise<Response>;
  readonly clock: Clock;
  readonly warn: (line: string) => void;
};

export type ReadBody<T> = (chunks: AsyncIterable<Uint8Array>) => Promise<T>;

class Retry {
  readonly reason: string;
  readonly waitMs: number | null;
  constructor(reason: string, waitMs: number | null) {
    this.reason = reason;
    this.waitMs = waitMs;
  }
}

type Attempt<T> = { readonly value: T } | Retry;

export const withCause = (error: unknown): string =>
  error instanceof Error && error.cause instanceof Error ? `${reasonOf(error)}: ${reasonOf(error.cause)}` : reasonOf(error);

const retry = (error: unknown) => new Retry(withCause(error), null);

const seconds = (ms: number) => `${ms / 1000} s`;

const isTransient = (status: number) => status === 408 || status === 429 || status >= 500;

function retryAfterMs(header: string | null, now: number): number | null {
  if (header === null) return null;
  const delaySeconds = Number(header);
  const ms = Number.isNaN(delaySeconds) ? Date.parse(header) - now : delaySeconds * 1000;
  return Number.isNaN(ms) ? null : Math.min(Math.max(ms, 0), RETRY_AFTER_CAP_MS);
}

function watchdog(clock: Clock) {
  const controller = new AbortController();
  return {
    signal: controller.signal,
    // A fresh `expired` for each call: a promise that never settles keeps every value raced against it, here every chunk.
    async within<T>(ms: number, expiry: (wait: string) => string, operation: () => Promise<T>): Promise<T> {
      const { promise: expired, reject: expire } = Promise.withResolvers<never>();
      const stop = clock.alarm(ms, () => {
        const timeout = new Error(expiry(seconds(ms)));
        expire(timeout);
        controller.abort(timeout);
      });
      try {
        return await Promise.race([operation(), expired]);
      } finally {
        stop();
      }
    },
  };
}

async function attempt<T>(url: string, read: ReadBody<T>, http: Http): Promise<Attempt<T>> {
  const dog = watchdog(http.clock);
  const response = await dog
    .within(RESPONSE_TIMEOUT_MS, (wait) => `no response within ${wait}`, () => http.fetch(url, { signal: dog.signal }))
    .catch(retry);
  if (response instanceof Retry) return response;
  if (!response.ok) {
    if (!isTransient(response.status)) throw new Error(`${url}: HTTP ${response.status}`);
    return new Retry(`HTTP ${response.status}`, retryAfterMs(response.headers.get("retry-after"), http.clock.now()));
  }
  const reader = (response.body ?? new ReadableStream<Uint8Array>()).getReader();
  const body: { cut: Retry | null } = { cut: null };
  async function* chunks(): AsyncGenerator<Uint8Array> {
    for (;;) {
      const next = await dog.within(IDLE_BODY_TIMEOUT_MS, (wait) => `no data for ${wait}`, () => reader.read()).catch((error: unknown) => {
        body.cut = retry(error);
        throw error;
      });
      if (next.done) return;
      yield next.value;
    }
  }
  try {
    return { value: await read(chunks()) };
  } catch (error) {
    if (body.cut === null) throw error;
    return body.cut;
  }
}

// The whole body goes through `read` inside each attempt: a connection cut mid-body is retried like one cut before
// the headers, and `read` only ever returns from a complete body.
export async function fetchBody<T>(url: string, read: ReadBody<T>, http: Http): Promise<T> {
  for (let attempted = 1; ; attempted++) {
    const outcome = await attempt(url, read, http);
    if (!(outcome instanceof Retry)) return outcome.value;
    const backoff = BACKOFF_MS[attempted - 1];
    if (backoff === undefined) throw new Error(`${url}: ${outcome.reason} (${ATTEMPTS} attempts)`);
    const wait = outcome.waitMs ?? backoff;
    http.warn(`${url}: attempt ${attempted}/${ATTEMPTS} failed (${outcome.reason}), retrying in ${seconds(wait)}`);
    await http.clock.sleep(wait);
  }
}

export async function bytesOf(chunks: AsyncIterable<Uint8Array>): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for await (const chunk of chunks) parts.push(chunk);
  const bytes = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}
