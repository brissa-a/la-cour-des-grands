import { setTimeout as sleep } from "node:timers/promises";
import type { Http } from "./http.ts";

export const liveHttp: Http = {
  fetch: (url, init) => fetch(url, init),
  clock: {
    now: () => Date.now(),
    sleep: (ms) => sleep(ms),
    alarm(ms, ring) {
      const timer = setTimeout(ring, ms);
      return () => clearTimeout(timer);
    },
  },
  warn: (line) => console.warn(line),
};
