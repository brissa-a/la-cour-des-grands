import { spawn } from "node:child_process"
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { availableParallelism, tmpdir } from "node:os"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"

// Mutation testing of what Stryker cannot mutate, the staging's scripts and compose file: each mutant breaks one behaviour in a scratch
// copy of server/, whose staging tests must then fail. A mutant whose text is no longer in its file stops the run before any test.
//   node test/mutateStaging.ts
type Mutant = { readonly file: string; readonly from: string; readonly to: string; readonly breaks: string }

const SCRIPT = "deploy/deploy-staging.sh"
const COMPOSE = "deploy/docker-compose.staging.yml"
const DATA = "deploy/staging-data.sh"
const COPY = "deploy/staging-data-copy.sh"
const REPORT = "deploy/stagingDataReport.ts"
const TESTS = ["test/deployStaging.test.ts", "test/stagingData.test.ts", "src/crawlers.test.ts"]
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
  { file: SCRIPT, from: "readonly DATA_VOLUME=lcdg-staging-data\n", to: "readonly DATA_VOLUME=lcdg-data\n", breaks: "the staging serves its own data volume" },
  { file: COMPOSE, from: "      - data:/data:ro\n", to: "      - production-data:/data:ro\n", breaks: "the staging's server mounts the staging's data, not production's" },
  { file: COMPOSE, from: "    name: lcdg-staging-data\n", to: "    name: lcdg-data\n", breaks: "the staging's data volume is not production's" },
  { file: COMPOSE, from: "    name: lcdg-staging-data\n    external: true\n", to: "    name: lcdg-staging-data\n", breaks: "the staging's data volume is never compose's own" },
  { file: COMPOSE, from: "      - production-data:/from:ro\n", to: "      - production-data:/from\n", breaks: "the copy mounts production's data read-only" },
  { file: COMPOSE, from: "    network_mode: none\n", to: "", breaks: "the copy of production's data runs without network" },
  {
    file: COMPOSE,
    from: "    profiles:\n      - data\n    image: lcdg-staging-pipeline:${LCDG_TAG:-latest}\n    build:",
    to: "    image: lcdg-staging-pipeline:${LCDG_TAG:-latest}\n    build:",
    breaks: "up never starts the pipeline",
  },
  { file: COMPOSE, from: '    command: ["node", "src/main.ts", "--skip-new-cutouts"]\n', to: "", breaks: "the pipeline runs once, never its scheduler and its notifications" },
  { file: COMPOSE, from: ', "--skip-new-cutouts"]', to: "]", breaks: "the staging's pipeline cuts out no photo" },
  { file: COMPOSE, from: "    cpu_shares: 128\n    pids_limit: 256\n", to: "    cpu_shares: 256\n    pids_limit: 256\n", breaks: "the staging's pipeline weighs less than production's on the CPU" },
  { file: COMPOSE, from: "  pipeline-cache:\n", to: "  pipeline-cache:\n    name: lcdg_pipeline-cache\n", breaks: "the pipeline's cache is not production's" },
  { file: DATA, from: "  *) usage ;;", to: "  *) ;;", breaks: "without --run or --yes staging-data.sh runs nothing" },
  { file: DATA, from: "unset NTFY_TOKEN ANTHROPIC_API_KEY\n", to: "", breaks: "no command of staging-data.sh gets the ntfy token or the Anthropic key" },
  { file: DATA, from: "ls-remote --heads origin", to: "ls-remote origin", breaks: "only a branch of origin vouches for the pipeline's commit" },
  { file: DATA, from: 'then die "no branch of origin holds $commit', to: "then printf '%s\\n' \"no branch of origin holds $commit", breaks: "a commit no branch of origin holds is refused" },
  { file: DATA, from: 'then die "$commit has no pipeline', to: "then printf '%s\\n' \"$commit has no pipeline", breaks: "a commit without the pipeline is refused" },
  { file: DATA, from: "server/deploy/staging-data-copy.sh server/deploy/stagingDataReport.ts ", to: "", breaks: "the copy and the report are among the checkout's files checked" },
  { file: DATA, from: 'then die "this checkout changed files', to: "then printf '%s\\n' \"this checkout changed files", breaks: "the files staging-data.sh takes from this checkout hold no change no commit holds" },
  { file: DATA, from: '  die "no volume $PRODUCTION_DATA', to: "  printf '%s\\n' \"no volume $PRODUCTION_DATA", breaks: "a missing production data volume stops staging-data.sh before the build" },
  {
    file: DATA,
    from: 'invoke read "Put this checkout\'s $COMPOSE_FILE in place of the commit\'s" cp "$here/docker-compose.staging.yml" "$commit_tree/$COMPOSE_FILE"\n',
    to: "",
    breaks: "the pipeline is built with the checkout's staging compose file",
  },
  { file: DATA, from: '--file "$commit_tree/$COMPOSE_FILE" --profile data)', to: '--file "$commit_tree/$COMPOSE_FILE")', breaks: "staging-data.sh's compose commands name the data profile" },
  { file: DATA, from: 'invoke write "Build the image', to: 'invoke read "Build the image', breaks: "the pipeline's build is a write, confirmed" },
  { file: DATA, from: 'if grep -qxF "$STAGING_DATA"', to: 'if grep -qF "$STAGING_DATA"', breaks: "only a volume of that very name counts as the staging's data" },
  { file: DATA, from: "if grep -qxF v2 ", to: "if grep -qF v2 ", breaks: "only a v2 folder counts as a data root copied" },
  { file: DATA, from: "if [[ $copied == yes ]]; then", to: "if true; then", breaks: "a data root not copied yet is copied" },
  { file: DATA, from: "needed_kb=$((data_kb + DOWNLOADS_KB))", to: "needed_kb=$data_kb", breaks: "the room needed counts the pipeline's downloads" },
  { file: DATA, from: "if ((free_kb < needed_kb)); then", to: "if ((free_kb <= needed_kb)); then", breaks: "exactly the room needed is enough" },
  { file: DATA, from: '"$PRODUCTION_DATA:/from:ro"', to: '"$PRODUCTION_DATA:/from"', breaks: "the measure mounts production's data read-only" },
  { file: DATA, from: '"$STAGING_DATA:/data:ro" "$IMAGE:$tag" ls -A /data', to: '"$STAGING_DATA:/data" "$IMAGE:$tag" ls -A /data', breaks: "the listing of the staging's data is read-only" },
  { file: DATA, from: "run --rm --network none --read-only)", to: "run --rm --read-only)", breaks: "the reading containers run without network" },
  { file: DATA, from: "  if [[ $volume == absent ]]; then", to: "  if false; then", breaks: "a missing staging data volume is created" },
  { file: DATA, from: '--label "com.docker.compose.project=$PROJECT" ', to: "", breaks: "the staging's data volume is labelled as the project's" },
  { file: DATA, from: '"$IMAGE:$tag" chown "$PIPELINE_USER" /data', to: '"$IMAGE:$tag" true', breaks: "the new volume belongs to the pipeline's user" },
  { file: DATA, from: 'ask write "Copy', to: 'ask read "Copy', breaks: "the copy is a write, confirmed" },
  { file: DATA, from: 'invoke write "Run the pipeline', to: 'invoke read "Run the pipeline', breaks: "the pipeline's run is a write, confirmed" },
  { file: DATA, from: "if ((pipeline_status == EXIT_LOCKED)); then", to: "if false; then", breaks: "a lock a killed run left is removed and the pipeline run again" },
  { file: DATA, from: 'if [[ -n $captured ]]; then die "another run', to: 'if false; then die "another run', breaks: "a lock a running staging pipeline holds is left alone" },
  { file: DATA, from: ' --filter "label=com.docker.compose.service=lcdg-staging-pipeline"', to: "", breaks: "only the staging pipeline's containers say whether its lock is held" },
  {
    file: DATA,
    from: '  capture read "Read who holds the lock of $STAGING_DATA, read-only" "${reader[@]}" --volume "$STAGING_DATA:/data:ro" "$IMAGE:$tag" cat /data/v2/.lock || true\n',
    to: "",
    breaks: "the holder of a stale lock is shown before its removal",
  },
  { file: DATA, from: '"$STAGING_DATA:/data:ro" "$IMAGE:$tag" cat', to: '"$STAGING_DATA:/data" "$IMAGE:$tag" cat', breaks: "the lock is read read-only" },
  { file: DATA, from: '"$IMAGE:$tag" rm /data/v2/.lock', to: '"$IMAGE:$tag" true', breaks: "a lock a killed run left is removed" },
  { file: DATA, from: 'invoke write "Remove the lock', to: 'invoke read "Remove the lock', breaks: "the lock's removal is a write, confirmed" },
  { file: DATA, from: "  run_pipeline\nfi\n", to: "fi\n", breaks: "the pipeline runs again once the stale lock is removed" },
  { file: DATA, from: 'eval "$report" 3>&- || true', to: "true", breaks: "staging-data.sh ends with where the data stands" },
  { file: DATA, from: "if ((pipeline_status != 0)); then die", to: "if false; then die", breaks: "a failed pipeline fails staging-data.sh" },
  { file: COPY, from: 'if [ -e "$data/v2" ]; then', to: "if false; then", breaks: "a data root already copied is left as it is" },
  { file: COPY, from: 'rm -rf "$data/.partial"\nmkdir', to: "mkdir", breaks: "a copy cut short is replaced" },
  { file: COPY, from: "-xpf -", to: "-xf -", breaks: "the copy keeps the modes whatever the umask" },
  { file: COPY, from: 'if [ -e "$data/.partial/v2/.lock" ]; then', to: "if false; then", breaks: "a copy taken during production's run is refused" },
  { file: COPY, from: ' || : >"$data/.partial/unread"; }', to: "; }", breaks: "a copy that cannot read the whole of production's data is refused" },
  { file: COPY, from: 'if [ -e "$data/.partial/unread" ]; then', to: "if false; then", breaks: "a copy that could not read the whole of production's data leaves no data root" },
  { file: COPY, from: '[ ! -e "$photos/${photo##*/}" ]', to: "true", breaks: "a cutout the staging's pipeline has is kept" },
  { file: COPY, from: 'cp "$photo" "$photos/"', to: "true", breaks: "the current photos become the staging pipeline's cutouts" },
  { file: REPORT, from: "? map.features.length : null", to: "? 0 : null", breaks: "the report counts the constituencies of map.geojson" },
  { file: REPORT, from: "map === null ?", to: "false ?", breaks: "the report says map.geojson is absent" },
  { file: REPORT, from: ' || !/^[0-9a-f]{40}$/.test(version)', to: "", breaks: "only a version of 40 hex digits is read" },
  { file: REPORT, from: "  process.exit(1)\n", to: "", breaks: "a data root without version fails the report" },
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
