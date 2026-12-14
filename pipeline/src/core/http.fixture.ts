import type { Http } from "./http.ts";

export const NOW = Date.parse("2026-12-14T06:00:00Z");

export type Reply = () => Promise<Response>;

const encoded = (chunk: string) => new TextEncoder().encode(chunk);

export const refused: Reply = () => Promise.reject(new TypeError("fetch failed", { cause: new Error("other side closed") }));

export const serves =
  (...chunks: string[]): Reply =>
  () => {
    const pending = [...chunks];
    return Promise.resolve(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            const chunk = pending.shift();
            if (chunk === undefined) controller.close();
            else controller.enqueue(encoded(chunk));
          },
        }),
      ),
    );
  };

export const answers =
  (status: number, headers: Record<string, string> = {}): Reply =>
  () =>
    Promise.resolve(new Response(null, { status, headers }));

export const hangs: Reply = () => new Promise(() => undefined);

export const breaksAfter =
  (first: string, then: "cut" | "stall"): Reply =>
  () => {
    let pulls = 0;
    return Promise.resolve(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            pulls++;
            if (pulls === 1) controller.enqueue(encoded(first));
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
export function server(...replies: Reply[]) {
  const urls: string[] = [];
  const signals: AbortSignal[] = [];
  const slept: number[] = [];
  const rang: number[] = [];
  const warnings: string[] = [];
  const http: Http = {
    fetch(url, { signal }) {
      urls.push(url);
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
  return { http, urls, signals, slept, rang, warnings };
}
