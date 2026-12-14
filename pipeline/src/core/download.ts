import { type Pinned, pinnedFile } from "./cache.ts";
import { type Job, job } from "./job.ts";
import { liveHttp } from "./liveHttp.ts";

export function download(definition: Pinned): Job<string> {
  return job({
    name: `download ${definition.name}`,
    dependencies: {},
    run: () => pinnedFile(definition, "cache/downloads", liveHttp),
  });
}
