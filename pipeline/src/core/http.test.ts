import assert from "node:assert/strict";
import { test } from "node:test";
import { type Http, type ReadBody, bytesOf, fetchBody } from "./http.ts";

const URL = "https://data.assemblee-nationale.fr/Scrutins.json.zip";
const NOW = Date.parse("2026-12-14T06:00:00Z");

type Reply = () => Promise<Response>;

const refused: Reply = () => Promise.reject(new TypeError("fetch failed", { cause: new Error("other side closed") }));
const serves =
  (...chunks: string[]): Reply =>
  () => {
    const pending = [...chunks];
    return Promise.resolve(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            const chunk = pending.shift();
            if (chunk === undefined) controller.close();
            else controller.enqueue(new TextEncoder().encode(chunk));
          },
        }),
      ),
    );
  };
const answers =
  (status: number, headers: Record<string, string> = {}): Reply =>
  () =>
    Promise.resolve(new Response(null, { status, headers }));
const hangs: Reply = () => new Promise(() => undefined);
const breaksAfter =
  (first: string, then: "cut" | "stall"): Reply =>
  () => {
    let pulls = 0;
    return Promise.resolve(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            pulls++;
            if (pulls === 1) controller.enqueue(new TextEncoder().encode(first));
            else if (then === "cut") controller.error(new TypeError("terminated", { cause: new Error("other side closed") }));
            else return new Promise(() => undefined);
            return undefined;
          },
        }),
      ),
    );
  };

// An alarm rings when what it watches has not settled by the next turn of the event loop: the fakes settle in
// microtasks, so only a reply that never comes times out, and no test waits for real.
function server(...replies: Reply[]) {
  const signals: AbortSignal[] = [];
  const slept: number[] = [];
  const rang: number[] = [];
  const warnings: string[] = [];
  const http: Http = {
    fetch(url, { signal }) {
      assert.equal(url, URL);
      signals.push(signal);
      const reply = replies.shift();
      if (reply === undefined) throw new Error("one request too many");
      return reply();
    },
    clock: {
      now: () => NOW,
      sleep(ms) {
        slept.push(ms);
        return Promise.resolve();
      },
      alarm(ms, ring) {
        let stopped = false;
        setImmediate(() => {
          if (stopped) return;
          rang.push(ms);
          ring();
        });
        return () => {
          stopped = true;
        };
      },
    },
    warn: (line) => warnings.push(line),
  };
  return { http, signals, slept, rang, warnings };
}

const text: ReadBody<string> = async (chunks) => new TextDecoder().decode(await bytesOf(chunks));

const retrying = (attempt: number, reason: string, wait: string) => `${URL}: attempt ${attempt}/4 failed (${reason}), retrying in ${wait}`;

test("a socket closed before any response is asked again after 5 then 20 s, and the third answer is kept", async () => {
  const { http, slept, warnings } = server(refused, refused, serves("fi", "le"));
  assert.equal(await fetchBody(URL, text, http), "file");
  assert.deepEqual(slept, [5_000, 20_000]);
  assert.deepEqual(warnings, [retrying(1, "fetch failed: other side closed", "5 s"), retrying(2, "fetch failed: other side closed", "20 s")]);
});

test("after four failed attempts, 85 s apart in all, the failure names the URL and the last reason", async () => {
  const { http, signals, slept, warnings } = server(refused, refused, refused, refused);
  await assert.rejects(fetchBody(URL, text, http), { message: `${URL}: fetch failed: other side closed (4 attempts)` });
  assert.deepEqual([signals.length, slept, warnings.length], [4, [5_000, 20_000, 60_000], 3]);
});

test("HTTP 408, 429 and 5xx are asked again, any other refusal fails at once", async () => {
  for (const status of [408, 429, 500, 503, 599]) {
    const { http, slept, warnings } = server(answers(status), serves("file"));
    assert.equal(await fetchBody(URL, text, http), "file");
    assert.deepEqual([slept, warnings], [[5_000], [retrying(1, `HTTP ${status}`, "5 s")]]);
  }
  for (const status of [400, 404, 407, 409, 428, 430, 499]) {
    const { http, signals, slept, warnings } = server(answers(status), serves("file"));
    await assert.rejects(fetchBody(URL, text, http), { message: `${URL}: HTTP ${status}` });
    assert.deepEqual([signals.length, slept, warnings], [1, [], []]);
  }
});

test("Retry-After, in seconds or as a date, replaces the backoff, within 0 and 2 minutes", async () => {
  const cases: [string, number][] = [
    ["45", 45_000],
    [new Date(NOW + 30_000).toUTCString(), 30_000],
    ["3600", 120_000],
    [new Date(NOW - 30_000).toUTCString(), 0],
    ["soon", 5_000],
  ];
  for (const [retryAfter, wait] of cases) {
    const { http, slept } = server(answers(503, { "retry-after": retryAfter }), serves("file"));
    assert.equal(await fetchBody(URL, text, http), "file");
    assert.deepEqual(slept, [wait], retryAfter);
  }
});

test("a server silent for 30 s is dropped, its request aborted, and asked again", async () => {
  const { http, signals, rang, warnings } = server(hangs, serves("file"));
  assert.equal(await fetchBody(URL, text, http), "file");
  assert.deepEqual([rang, signals.map((signal) => signal.aborted)], [[30_000], [true, false]]);
  assert.deepEqual(warnings, [retrying(1, "no response within 30 s", "5 s")]);
});

test("a body that stops coming for 60 s is dropped and downloaded again", async () => {
  const { http, rang, warnings } = server(breaksAfter("fi", "stall"), serves("file"));
  assert.equal(await fetchBody(URL, text, http), "file");
  assert.deepEqual([rang, warnings], [[60_000], [retrying(1, "no data for 60 s", "5 s")]]);
});

test("a connection cut mid-body is retried, and the reader only ever returns from a complete body", async () => {
  const { http, warnings } = server(breaksAfter("fi", "cut"), serves("file"));
  const returned: string[] = [];
  const recorded: ReadBody<string> = async (chunks) => {
    const body = await text(chunks);
    returned.push(body);
    return body;
  };
  assert.equal(await fetchBody(URL, recorded, http), "file");
  assert.deepEqual([returned, warnings], [["file"], [retrying(1, "terminated: other side closed", "5 s")]]);
});

test("an error of the reader itself, such as a wrong checksum, fails at once", async () => {
  const { http, signals, warnings } = server(serves("file"), serves("file"));
  const mismatch = new Error("sha256 mismatch");
  const checked: ReadBody<string> = async (chunks) => {
    await text(chunks);
    throw mismatch;
  };
  await assert.rejects(fetchBody(URL, checked, http), (error) => error === mismatch);
  assert.deepEqual([signals.length, warnings], [1, []]);
});

test("a reader slower than the timeouts between two chunks is not cut off", async () => {
  const { http, rang, warnings } = server(serves("fi", "le"));
  const slow: ReadBody<string> = async (chunks) => {
    let body = "";
    for await (const chunk of chunks) {
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));
      body += new TextDecoder().decode(chunk);
    }
    return body;
  };
  assert.equal(await fetchBody(URL, slow, http), "file");
  assert.deepEqual([rang, warnings], [[], []]);
});
