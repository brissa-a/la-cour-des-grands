import { spawn } from "node:child_process"
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { availableParallelism, tmpdir } from "node:os"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"

// Mutation testing of what Stryker cannot mutate, the staging's script and compose file: each mutant breaks one behaviour in a scratch
// copy of server/, whose staging tests must then fail. A mutant whose text is no longer in its file stops the run before any test.
//   node test/mutateStaging.ts
type Mutant = { readonly file: string; readonly from: string; readonly to: string; readonly breaks: string }

const SCRIPT = "deploy/deploy-staging.sh"
const COMPOSE = "deploy/docker-compose.staging.yml"
const TESTS = ["test/deployStaging.test.ts", "src/crawlers.test.ts"]
const NOT_COPIED = new Set(["node_modules", "cache", ".stryker-tmp", "reports"])

const MUTANTS: readonly Mutant[] = [
  { file: COMPOSE, from: "      - data:/data:ro\n", to: "      - data:/data\n", breaks: "production's data is mounted read-only" },
  { file: COMPOSE, from: "    name: lcdg-data\n    external: true\n", to: "    name: lcdg-data\n", breaks: "production's data volume is never the staging's own" },
  { file: COMPOSE, from: "  cache:\n", to: "  cache:\n    name: lcdg_cache\n", breaks: "the render cache is not production's" },
  { file: COMPOSE, from: "  read_only: true\n", to: "  read_only: false\n", breaks: "the containers run read-only" },
  { file: COMPOSE, from: '      PORT: "8080"\n', to: '      PORT: "8080"\n      NTFY_TOKEN: ${NTFY_TOKEN:-}\n', breaks: "no container gets the ntfy token" },
  { file: COMPOSE, from: "lcdg-staging.priority=100", to: "lcdg-staging.priority=19", breaks: "the site's route outranks production's redirect of lcdg.kxv.fr" },
  { file: COMPOSE, from: "lcdg-staging-og.rule=Host(`lcdg.kxv.fr`)", to: "lcdg-staging-og.rule=Host(`cour-des-grands.fr`)", breaks: "every route answers lcdg.kxv.fr, none of production's hosts" },
  { file: COMPOSE, from: "lcdg-staging-data.middlewares=lcdg-staging-noindex,", to: "lcdg-staging-data.middlewares=", breaks: "the data answers X-Robots-Tag: noindex" },
  {
    file: COMPOSE,
    from: "lcdg-staging.middlewares=lcdg-staging-noindex,lcdg-staging-ratelimit,",
    to: "lcdg-staging.middlewares=lcdg-staging-ratelimit,lcdg-staging-noindex,",
    breaks: "noindex is set before a rate limit can answer",
  },
  { file: SCRIPT, from: "  *) usage ;;", to: "  *) ;;", breaks: "without --run or --yes it runs nothing" },
  { file: SCRIPT, from: "unset NTFY_TOKEN ANTHROPIC_API_KEY\n", to: "", breaks: "no command gets the ntfy token or the Anthropic key" },
  { file: SCRIPT, from: "ls-remote --heads origin", to: "ls-remote origin", breaks: "only a branch of origin vouches for a commit, not a pull request's head nor a tag" },
  {
    file: SCRIPT,
    from: 'rev-list --max-count=1 "$commit" --not "${heads[@]}"',
    to: 'rev-list --max-count=1 "$commit" --not --remotes=origin',
    breaks: "origin's own list, not the local origin/ refs, says which commits it holds",
  },
  { file: SCRIPT, from: 'then die "this checkout changed files', to: "then printf '%s\\n' \"this checkout changed files", breaks: "the files staging takes from this checkout hold no change no commit holds" },
  {
    file: SCRIPT,
    from: 'checkout_files=(server/deploy/deploy-staging.sh server/deploy/confirm.sh "$COMPOSE_FILE")',
    to: "checkout_files=(server/deploy/deploy-staging.sh server/deploy/confirm.sh)",
    breaks: "the staging compose file is among the checkout's files checked",
  },
  { file: SCRIPT, from: "then die \"no branch of origin holds this checkout's HEAD", to: "then printf '%s\\n' \"no branch of origin holds this checkout's HEAD", breaks: "a branch of origin holds the checkout's HEAD" },
  { file: SCRIPT, from: '  die "no volume $DATA_VOLUME', to: "  printf '%s\\n' \"no volume $DATA_VOLUME", breaks: "a missing data volume stops the deploy before the build" },
  {
    file: SCRIPT,
    from: 'invoke read "Put this checkout\'s $COMPOSE_FILE in place of the commit\'s" cp "$here/docker-compose.staging.yml" "$commit_tree/$COMPOSE_FILE"\n',
    to: "",
    breaks: "the checkout's staging compose file replaces the commit's",
  },
  { file: SCRIPT, from: 'invoke write "Build the image', to: 'invoke read "Build the image', breaks: "the build is a write, confirmed" },
  { file: SCRIPT, from: "if [[ ${LCDG_ALLOW_OLDER_VERSION:-} == 1 ]]", to: "if [[ -n ${LCDG_ALLOW_OLDER_VERSION:-} ]]", breaks: "only LCDG_ALLOW_OLDER_VERSION=1 accepts an older data version" },
  { file: SCRIPT, from: '"$DATA_VOLUME:/data:ro"', to: '"$DATA_VOLUME:/data"', breaks: "the data check mounts the data read-only" },
  { file: SCRIPT, from: "--network none --read-only", to: "--read-only", breaks: "the data check runs without network" },
  { file: SCRIPT, from: '  die "$IMAGE:$tag cannot serve', to: "  printf '%s\\n' \"$IMAGE:$tag cannot serve", breaks: "an image that cannot serve the data stops the deploy before the start" },
  { file: SCRIPT, from: " --remove-orphans", to: "", breaks: "the start removes the containers of services the compose file no longer names" },
  { file: SCRIPT, from: "ready=fail\n", to: "ready=ok\n", breaks: "a health never ready fails the deploy" },
  { file: SCRIPT, from: "$(seq 60)", to: "$(seq 1)", breaks: "the health is read again until the data has loaded" },
  { file: SCRIPT, from: "    ready=ok\n    break\n", to: "    ready=ok\n", breaks: "the reads stop once the data has loaded" },
  { file: SCRIPT, from: "  noindex=fail\n", to: "  noindex=ok\n", breaks: "an answer without X-Robots-Tag fails the deploy" },
  { file: SCRIPT, from: "live=fail\n", to: "live=ok\n", breaks: "a failing live test fails the deploy" },
  { file: SCRIPT, from: "printf 'The render cache of", to: ": 'The render cache of", breaks: "the summary names the render cache volume that stays" },
]

const server = fileURLToPath(new URL("..", import.meta.url))

for (const mutant of MUTANTS) {
  const found = (await readFile(join(server, mutant.file), "utf8")).split(mutant.from).length - 1
  if (found !== 1) throw new Error(`${mutant.file} holds ${JSON.stringify(mutant.from)} ${found} times, not once: update the mutant "${mutant.breaks}"`)
}

async function copyOfServer(scratch: string, mutant: Mutant | null): Promise<string> {
  const copy = join(await mkdtemp(join(scratch, "copy-")), "server")
  await cp(server, copy, { recursive: true, filter: source => !NOT_COPIED.has(relative(server, source)) })
  if (mutant !== null) {
    const path = join(copy, mutant.file)
    await writeFile(path, (await readFile(path, "utf8")).split(mutant.from).join(mutant.to))
  }
  return copy
}

type TestRun = { readonly passed: boolean; readonly failing: readonly string[]; readonly output: string }

async function runTests(copy: string): Promise<TestRun> {
  const child = spawn(process.execPath, ["--test", "--test-reporter=spec", ...TESTS], { cwd: copy, stdio: ["ignore", "pipe", "pipe"] })
  let output = ""
  child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()))
  child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()))
  const status = await new Promise<number | null>(resolve => child.once("close", resolve))
  const failing = new Set(output.split("\n").flatMap(line => /^✖ (.*) \([\d.]+ms\)$/.exec(line)?.[1] ?? []))
  return { passed: status === 0, failing: [...failing], output }
}

const scratch = await mkdtemp(join(tmpdir(), "server-mutate-staging-"))
try {
  const unmutated = await runTests(await copyOfServer(scratch, null))
  if (!unmutated.passed) {
    process.stdout.write(unmutated.output)
    throw new Error("the staging's tests fail on server/ unmutated: no mutant can tell anything")
  }
  const queue = [...MUTANTS]
  const survivors: Mutant[] = []
  const worker = async () => {
    for (let mutant = queue.shift(); mutant !== undefined; mutant = queue.shift()) {
      const { passed, failing } = await runTests(await copyOfServer(scratch, mutant))
      if (passed) survivors.push(mutant)
      const verdict = passed ? "SURVIVED" : `killed by ${failing.length} test(s): ${(failing[0] ?? "a run that did not finish").slice(0, 80)}…`
      process.stdout.write(`${mutant.file}: ${mutant.breaks}: ${verdict}\n`)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, worker))
  process.stdout.write(`${MUTANTS.length - survivors.length} of ${MUTANTS.length} mutants killed\n`)
  if (survivors.length > 0) process.exitCode = 1
} finally {
  await rm(scratch, { recursive: true, force: true })
}
