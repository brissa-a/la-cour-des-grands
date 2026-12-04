import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { appendFile, chmod, link, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { after, test } from "node:test"
import {
  type Call, callOf, commitAll, DATA_COPY, DATA_REPORT, DATA_SCRIPT, git, GIT_ENV, KEY, PRODUCTION_DATA, PRODUCTION_PROJECT, PROJECT, put, RECORD, repository, scratch,
  shown, STAGING_COMPOSE, STAGING_DATA, TOKEN, UNCOMMITTED, valueAfter,
} from "./stagingFixture.ts"

after(() => rm(scratch, { recursive: true, force: true }))

const COPY = new URL(`../../${DATA_COPY}`, import.meta.url)
const REPORT = new URL(`../../${DATA_REPORT}`, import.meta.url)
const VERSION = "62c12cb6525a34e79690acb7bb91252ef6226a41"
const OLDER = "7f0ad077e1f7b667f50d56a6d952b1b602178468"
const DEFAULT_COMMIT = "origin/claude/recursing-stonebraker-8b3425"

type Staging = { readonly root: string; readonly photos: string }

// A data root as production's pipeline leaves it: two versions whose files are hard links into .store, read-only, and the photos of each.
async function productionData(): Promise<string> {
  const root = await mkdtemp(join(scratch, "production-"))
  const v2 = join(root, "v2")
  await mkdir(join(v2, ".store"), { recursive: true })
  await mkdir(join(v2, ".runs"))
  const stored = async (content: string, ...paths: readonly string[]) => {
    const store = join(v2, ".store", Buffer.from(content).toString("hex"))
    await writeFile(store, content)
    await chmod(store, 0o444)
    for (const path of paths) {
      await mkdir(join(v2, path, ".."), { recursive: true })
      await link(store, join(v2, path))
    }
  }
  await stored("catalog", `${VERSION}/catalog.json`, `${OLDER}/catalog.json`)
  await stored("photo PA1", `${VERSION}/photos/PA1.webp`, `${OLDER}/photos/PA1.webp`)
  await stored("photo PA2", `${VERSION}/photos/PA2.webp`)
  await stored("photo PA9", `${OLDER}/photos/PA9.webp`)
  await writeFile(join(v2, "current.json"), JSON.stringify({ version: VERSION, publishedAt: "2026-12-04T06:02:59.869Z" }))
  await writeFile(join(v2, ".runs/last.json"), JSON.stringify({ status: "published", exitCode: 0 }))
  return root
}

async function stagingDirs(): Promise<Staging> {
  const root = await mkdtemp(join(scratch, "staging-"))
  return { root: join(root, "data"), photos: join(root, "output/photos") }
}

type Copy = { readonly status: number | null; readonly stdout: string; readonly stderr: string }

const copyScript = await readFile(COPY, "utf8")

function copy(from: string, to: Staging, umask = "022"): Copy {
  const run = spawnSync("sh", ["-c", `umask ${umask} && exec sh -s "$@"`, "sh", from, to.root, to.photos], { input: copyScript, encoding: "utf8" })
  return { status: run.status, stdout: run.stdout, stderr: run.stderr }
}

async function tree(root: string): Promise<ReadonlyMap<string, string>> {
  const files = new Map<string, string>()
  const walk = async (folder: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name)
      const info = await stat(path)
      const mode = (info.mode & 0o777).toString(8)
      if (entry.isDirectory()) {
        files.set(`${prefix}${entry.name}/`, mode)
        await walk(path, `${prefix}${entry.name}/`)
      } else files.set(`${prefix}${entry.name}`, `${mode} ${await readFile(path, "utf8")}`)
    }
  }
  await walk(root, "")
  return files
}

test("the copy takes production's data root whole, its hard links and modes kept whatever the umask, and gives the staging pipeline the current version's photos as its cutouts, keeping a cutout it has, without changing production's data", async () => {
  const production = await productionData()
  const before = await tree(production)
  const staging = await stagingDirs()
  await mkdir(staging.root, { recursive: true })
  await put(staging.photos, "PA1.webp", "a cutout of the staging's own")
  const { status, stderr, stdout } = copy(production, staging, "077")
  assert.equal(status, 0, stderr)
  assert.match(stdout, new RegExp(`current version ${VERSION}`))
  assert.deepEqual(await tree(staging.root), before)
  assert.deepEqual(await tree(production), before)
  const [catalog, older] = await Promise.all([stat(join(staging.root, "v2", VERSION, "catalog.json")), stat(join(staging.root, "v2", OLDER, "catalog.json"))])
  assert.deepEqual([catalog.ino, catalog.nlink], [older.ino, 3])
  assert.deepEqual([...(await tree(staging.photos)).keys()].toSorted(), ["PA1.webp", "PA2.webp"])
  assert.equal(await readFile(join(staging.photos, "PA1.webp"), "utf8"), "a cutout of the staging's own")
  assert.equal(await readFile(join(staging.photos, "PA2.webp"), "utf8"), "photo PA2")
})

test("a copy taken while production's pipeline holds its lock leaves no data root, and a later one replaces what a copy cut short left", async () => {
  const production = await productionData()
  const staging = await stagingDirs()
  await mkdir(staging.root, { recursive: true })
  await writeFile(join(production, "v2/.lock"), "a run")
  const locked = copy(production, staging)
  assert.equal(locked.status, 1)
  assert.match(locked.stderr, /production's pipeline was running/)
  assert.deepEqual(await readdir(staging.root), [])
  await mkdir(join(staging.root, ".partial/v2/half"), { recursive: true })
  await rm(join(production, "v2/.lock"))
  const later = copy(production, staging)
  assert.equal(later.status, 0, later.stderr)
  assert.deepEqual(await tree(staging.root), await tree(production))
})

test("a copy that cannot read a file of production's data root leaves no data root, and a later one copies it whole once it can", async () => {
  const production = await productionData()
  const staging = await stagingDirs()
  await mkdir(staging.root, { recursive: true })
  const unreadable = join(production, "v2", VERSION, "votes.csv")
  await writeFile(unreadable, "votes")
  await chmod(unreadable, 0o000)
  const cut = copy(production, staging)
  assert.equal(cut.status, 1, cut.stdout)
  assert.match(cut.stderr, /could not read the whole of .*\/v2: nothing copied/)
  assert.deepEqual(await readdir(staging.root), [])
  assert.deepEqual(await readdir(staging.photos).catch(() => []), [])
  await chmod(unreadable, 0o444)
  const later = copy(production, staging)
  assert.equal(later.status, 0, later.stderr)
  assert.deepEqual(await tree(staging.root), await tree(production))
})

test("a second copy changes nothing in a data root already copied, which the staging pipeline has written since", async () => {
  const production = await productionData()
  const staging = await stagingDirs()
  await mkdir(staging.root, { recursive: true })
  assert.equal(copy(production, staging).status, 0)
  await writeFile(join(staging.root, "v2/current.json"), "written by the staging's pipeline")
  const copied = await tree(staging.root)
  const again = copy(production, staging)
  assert.equal(again.status, 0, again.stderr)
  assert.match(again.stdout, /nothing copied/)
  assert.deepEqual(await tree(staging.root), copied)
})

const reportScript = await readFile(REPORT, "utf8")

function report(root: string): { readonly status: number | null; readonly stdout: string } {
  const run = spawnSync(process.execPath, ["--input-type=module-typescript", "-", root], { input: reportScript, encoding: "utf8" })
  return { status: run.status, stdout: run.stdout }
}

test("the report says the current version, how many constituencies constituencies/map.geojson holds or that it is absent, and the last run; without a version of 40 hex digits it fails", async () => {
  const production = await productionData()
  assert.deepEqual(report(production), {
    status: 0,
    stdout: `current version: ${VERSION}, published 2026-12-04T06:02:59.869Z\nconstituencies/map.geojson: absent\nlast run: published, exit 0, finished unknown\n`,
  })
  await put(production, `v2/${VERSION}/constituencies/map.geojson`, JSON.stringify({ type: "FeatureCollection", features: [{}, {}, {}] }))
  await writeFile(join(production, "v2/.runs/last.json"), JSON.stringify({ status: "rejected", exitCode: 3, finishedAt: "2026-12-04T07:00:00.000Z" }))
  assert.match(report(production).stdout, /^constituencies\/map\.geojson: 3 constituencies\nlast run: rejected, exit 3, finished 2026-12-04T07:00:00\.000Z\n$/m)
  const empty = await mkdtemp(join(scratch, "empty-"))
  const none = report(empty)
  assert.equal(none.status, 1)
  assert.match(none.stdout, /names no version: no data published/)
  await writeFile(join(production, "v2/current.json"), JSON.stringify({ version: `../${VERSION}` }))
  assert.deepEqual(report(production), { status: 1, stdout: `${join(production, "v2")}/current.json names no version: no data published\n` })
})

type Fake = {
  readonly production?: "absent"
  readonly volume?: "absent"
  readonly copied?: "yes"
  readonly freeKb?: number
  readonly pipeline?: readonly [number, ...number[]]
  readonly running?: string
}

const DATA_KB = 141_000

// docker: the volume and data root as the case says, a disk with freeKb free, the pipeline's exit code, the copy's stdin kept, and the
// report run for real against a data root of production's form.
const FAKE_DOCKER = `#!/usr/bin/env node
${RECORD}
const { readdirSync, readFileSync, writeFileSync } = require("node:fs")
const { dirname, join, resolve } = require("node:path")
const line = args.join(" ")
const files = (folder, prefix) => readdirSync(folder, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? files(join(folder, entry.name), prefix + entry.name + "/") : [[prefix + entry.name, readFileSync(join(folder, entry.name), "utf8")]])
if (args.at(-2) === "build") {
  const context = resolve(dirname(args[args.indexOf("--file") + 1]), "../..")
  writeFileSync(process.env.FAKE_BUILT, JSON.stringify({ context, files: Object.fromEntries(files(context, "")) }))
}
if (line.includes("volume inspect") && process.env.FAKE_PRODUCTION === "absent") process.exit(1)
if (line.includes("volume ls")) process.stdout.write((process.env.FAKE_VOLUME === "absent" ? "" : "${STAGING_DATA}\\n") + "${STAGING_DATA}-old\\n")
if (line.endsWith("ls -A /data")) process.stdout.write(process.env.FAKE_COPIED === "yes" ? ".partial\\nv2\\n" : "v2-old\\n")
if (line.includes("du -sk /from")) process.stdout.write("${DATA_KB}\\t/from\\nFilesystem 1024-blocks Used Available Capacity Mounted on\\n/dev/sda2 243450236 70000000 " + process.env.FAKE_FREE_KB + " 31% /from\\n")
if (args.at(-1) === "lcdg-staging-data-copy") writeFileSync(process.env.FAKE_COPY, readFileSync(0))
const isPipelineRun = call => call.args.at(-1) === "lcdg-staging-pipeline" && call.args.includes("run")
if (isPipelineRun({ args })) {
  const runs = readFileSync(process.env.FAKE_LOG, "utf8").split("\\n").filter(Boolean).map(JSON.parse).filter(isPipelineRun).length
  const codes = process.env.FAKE_PIPELINE.split(",")
  process.exit(Number(codes[Math.min(runs, codes.length) - 1]))
}
if (args.includes("ps")) process.stdout.write(process.env.FAKE_RUNNING)
if (line.endsWith("cat /data/v2/.lock")) process.stdout.write('{"pid":1,"host":"4f2a9c1b7e30","since":"2026-12-04T03:00:00.000Z"}\\n')
if (args.includes("--input-type=module-typescript")) {
  const report = require("node:child_process").spawnSync(process.execPath, ["--input-type=module-typescript", "-", process.env.FAKE_DATA_ROOT], { input: readFileSync(0), stdio: ["pipe", "inherit", "inherit"] })
  process.exit(report.status)
}
`

type Run = { readonly status: number | null; readonly stdout: string; readonly stderr: string; readonly calls: readonly Call[]; readonly copied: string | null; readonly built: ReadonlyMap<string, string> | null }

async function stagingData(checkout: string, args: readonly string[], fake: Fake = {}): Promise<Run> {
  const run = await mkdtemp(join(scratch, "run-"))
  const bin = join(run, "bin")
  await mkdir(bin)
  await writeFile(join(bin, "docker"), FAKE_DOCKER)
  await chmod(join(bin, "docker"), 0o755)
  const [log, copied, built] = [join(run, "calls.jsonl"), join(run, "copy.sh"), join(run, "built.json")]
  await writeFile(log, "")
  const child = spawn(join(checkout, DATA_SCRIPT), args, {
    detached: true,
    env: {
      ...GIT_ENV,
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      HOME: run,
      TMPDIR: run,
      NTFY_TOKEN: TOKEN,
      ANTHROPIC_API_KEY: KEY,
      FAKE_LOG: log,
      FAKE_COPY: copied,
      FAKE_BUILT: built,
      FAKE_DATA_ROOT: await productionData(),
      FAKE_PRODUCTION: fake.production ?? "",
      FAKE_VOLUME: fake.volume ?? "",
      FAKE_COPIED: fake.copied ?? "",
      FAKE_FREE_KB: String(fake.freeKb ?? 150_000_000),
      FAKE_PIPELINE: (fake.pipeline ?? [0]).join(","),
      FAKE_RUNNING: fake.running ?? "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  })
  let [stdout, stderr] = ["", ""]
  child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()))
  child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()))
  const status = await new Promise<number | null>(resolve => child.once("close", resolve))
  const calls = (await readFile(log, "utf8")).split("\n").filter(Boolean).map(callOf)
  const files: unknown = existsSync(built) ? JSON.parse(await readFile(built, "utf8")) : null
  const builtFiles = typeof files === "object" && files !== null && "files" in files && typeof files.files === "object" && files.files !== null ? new Map(Object.entries(files.files).map(([path, content]) => [path, String(content)])) : null
  return { status, stdout, stderr, calls, copied: existsSync(copied) ? await readFile(copied, "utf8") : null, built: builtFiles }
}

const docker = (calls: readonly Call[]) => calls.filter(call => call.tool === "docker")
const writesOf = (stderr: string) => {
  const lines = stderr.split("\n")
  return lines.flatMap((line, index) => (line.startsWith("  $ ") && lines[index + 1] === "WRITE (--yes): running" ? [line.slice(4)] : []))
}
const named = (calls: readonly Call[], word: string) => docker(calls).filter(call => call.args.includes(word))

test("without --run or --yes, or with more than one commit, staging-data.sh runs nothing", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  for (const args of [[], ["--copy"], ["--yes", "main", "branch"], ["--yes", "--all"]]) {
    const { status, stderr, calls } = await stagingData(checkout, args)
    assert.equal(status, 2, args.join(" "))
    assert.match(stderr, /^usage: server\/deploy\/staging-data\.sh --run\|--yes/, args.join(" "))
    assert.deepEqual(calls, [], args.join(" "))
  }
})

test("a commit no branch of origin holds, one without the pipeline, a change of this checkout's files no commit holds, or production's data volume missing stop staging-data.sh before it builds or writes anything", { timeout: 120_000 }, async () => {
  const cases: readonly (readonly [string, RegExp, (checkout: string) => Promise<readonly string[]>, Fake])[] = [
    ["never pushed", /no branch of origin holds [0-9a-f]{40}: push it first/, async checkout => {
      await put(checkout, "pipeline/src/main.ts", "committed, never pushed")
      await commitAll(checkout, "local")
      return ["--yes", "HEAD"]
    }, {}],
    ["held by origin only as a pull request's head", /no branch of origin holds [0-9a-f]{40}: push it first/, async checkout => {
      await put(checkout, "pipeline/src/main.ts", "in a pull request")
      await commitAll(checkout, "pull request")
      await git(checkout, "push", "--quiet", "origin", "HEAD:refs/pull/1/head")
      return ["--yes", "HEAD"]
    }, {}],
    ["no pipeline", /has no pipeline\/deploy\/Dockerfile or pipeline\/src\/main\.ts/, async checkout => ["--yes", await git(checkout, "rev-list", "--max-parents=0", "HEAD")], {}],
    ...[DATA_SCRIPT, DATA_COPY, DATA_REPORT, STAGING_COMPOSE, "server/deploy/confirm.sh"].map(path =>
      [`${path} changed`, /this checkout changed files this script takes from it/, async (checkout: string) => {
        await appendFile(join(checkout, path), UNCOMMITTED)
        return ["--yes", "main"]
      }, {}] as const),
    ["production's data missing", new RegExp(`no volume ${PRODUCTION_DATA} on abysshopper`), () => Promise.resolve(["--yes", "main"]), { production: "absent" }],
  ]
  for (const [name, reason, make, fake] of cases) {
    const { checkout } = await repository()
    const { status, stderr, calls } = await stagingData(checkout, await make(checkout), fake)
    assert.equal(status, 1, name)
    assert.match(stderr, reason, name)
    assert.deepEqual(docker(calls).filter(call => call.args.includes("build") || call.args.includes("run") || call.args.includes("create")), [], name)
    assert.deepEqual(writesOf(stderr), [], name)
  }
})

test("a first run builds the pipeline from the commit's files with this checkout's staging compose file, creates the staging's data volume for the pipeline's user, copies production's data into it read-only, runs the pipeline once and reports, each write shown and marked", { timeout: 60_000 }, async () => {
  const repo = await repository()
  await git(repo.checkout, "update-ref", `refs/remotes/${DEFAULT_COMMIT}`, repo.branch)
  const { status, stdout, stderr, calls, copied, built } = await stagingData(repo.checkout, ["--yes"], { volume: "absent" })
  assert.equal(status, 0, stderr)
  assert.equal(built?.get("pipeline/src/main.ts"), "on a branch")
  assert.equal(built.get(STAGING_COMPOSE)?.trim(), (await git(repo.checkout, "show", `HEAD:${STAGING_COMPOSE}`)).trim())
  assert.equal(copied, await readFile(COPY, "utf8"))
  const tag = repo.branch.slice(0, 12)
  const sent = docker(calls)
  for (const { args } of sent.filter(call => call.args.includes("compose"))) {
    assert.deepEqual([valueAfter(args, "--project-name"), valueAfter(args, "--profile")], [PROJECT, "data"], args.join(" "))
    assert.ok(valueAfter(args, "--file").endsWith(`/${STAGING_COMPOSE}`), args.join(" "))
  }
  assert.deepEqual(new Set(sent.filter(call => call.args.includes("compose")).map(call => call.tag)), new Set([tag]))
  const order: readonly ((args: readonly string[]) => boolean)[] = [
    args => args.at(-2) === "build",
    args => args.includes("du -sk /from && df -Pk /from"),
    args => args.includes("create"),
    args => args.includes("chown"),
    args => args.at(-1) === "lcdg-staging-data-copy",
    args => args.at(-1) === "lcdg-staging-pipeline" && args.includes("run"),
    args => args.includes("--input-type=module-typescript"),
  ]
  const at = order.map(step => sent.findIndex(call => step(call.args)))
  assert.ok(at.every((index, i) => index >= 0 && (i === 0 || index > (at[i - 1] ?? 0))), `${JSON.stringify(at)} ${sent.map(call => call.args.join(" ")).join("\n")}`)
  const create = named(calls, "create")[0]?.args ?? []
  assert.deepEqual([create.at(-1), valueAfter(create, "--label")], [STAGING_DATA, `com.docker.compose.project=${PROJECT}`])
  assert.ok(named(calls, "chown")[0]?.args.join(" ").endsWith(`--volume ${STAGING_DATA}:/data lcdg-staging-pipeline:${tag} chown 10002:10002 /data`))
  assert.deepEqual(writesOf(stderr).map(command => ["build", "create", "chown", "lcdg-staging-data-copy", "lcdg-staging-pipeline"].find(word => command.includes(` ${word}`)) ?? command), ["build", "create", "chown", "lcdg-staging-data-copy", "lcdg-staging-pipeline"])
  assert.match(stdout, new RegExp(`current version: ${VERSION}`))
  assert.match(stdout, /constituencies\/map\.geojson: absent/)
})

test("staging-data.sh, whether the staging's data volume is missing, empty, copied or locked by a killed run, never mounts production's data but read-only, reads only read-only and without network, never names production's project nor removes anything but the staging's stale lock, and the ntfy token and the Anthropic key reach no command", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const runs = await Promise.all(([{ volume: "absent" }, {}, { copied: "yes" }, { copied: "yes", pipeline: [4, 0] }] as const).map(fake => stagingData(checkout, ["--yes", "main"], fake)))
  assert.ok(runs.some(({ calls }) => calls.some(call => call.args.join(" ").endsWith("ls -A /data"))))
  assert.ok(runs.some(({ calls }) => named(calls, "rm").length > 0))
  for (const { status, stderr, calls } of runs) {
    assert.equal(status, 0, stderr)
    for (const call of calls) assert.deepEqual([call.token, call.key], [null, null], `${call.tool} ${call.args.join(" ")}`)
    assert.ok(!stderr.includes(TOKEN) && !stderr.includes(KEY))
    for (const { args } of docker(calls)) {
      const line = args.join(" ")
      assert.ok(!args.includes("-p") && !args.includes("-f") && !args.includes(PRODUCTION_PROJECT), line)
      assert.doesNotMatch(line.replace(/ rm \/data\/v2\/\.lock$/, ""), /docker-compose\.yml|(^| )(down|rm|rmi|prune)( |$)/, line)
      for (const [index, arg] of args.entries()) {
        if (arg === "--volume" && (args[index + 1] ?? "").startsWith(`${PRODUCTION_DATA}:`)) assert.match(args[index + 1] ?? "", /:ro$/, line)
        if (arg === "--volume" && args.includes("--network") && !args.includes("chown") && !args.includes("rm")) assert.match(args[index + 1] ?? "", /:ro$/, line)
        if (arg === "--volume" && (args.includes("chown") || args.includes("rm"))) assert.equal(args[index + 1], `${STAGING_DATA}:/data`, line)
      }
    }
    for (const { args } of docker(calls).filter(call => call.args.includes("run") && !call.args.includes("compose"))) {
      assert.ok(valueAfter(args, "--network") === "none" && args.includes("--rm"), args.join(" "))
    }
  }
})

test("a disk without room for production's data and the pipeline's downloads stops staging-data.sh before it creates or copies anything", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const needed = DATA_KB + 4 * 1024 * 1024
  const short = await stagingData(checkout, ["--yes", "main"], { volume: "absent", freeKb: needed - 1 })
  assert.equal(short.status, 1)
  assert.match(short.stderr, new RegExp(`has ${needed - 1} kB free, ${needed} needed: nothing was copied`))
  assert.deepEqual(writesOf(short.stderr).filter(command => !command.endsWith(" build lcdg-staging-pipeline")), [])
  const enough = await stagingData(checkout, ["--yes", "main"], { volume: "absent", freeKb: needed })
  assert.equal(enough.status, 0, enough.stderr)
})

test("run again, staging-data.sh copies nothing into a data root already there, creates no volume that exists, and runs the pipeline again", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const again = await stagingData(checkout, ["--yes", "main"], { copied: "yes" })
  assert.equal(again.status, 0, again.stderr)
  assert.match(again.stdout, new RegExp(`${STAGING_DATA} holds a data root already: not copied again`))
  assert.equal(again.copied, null)
  assert.deepEqual([named(again.calls, "create"), named(again.calls, "chown")], [[], []])
  assert.equal(docker(again.calls).filter(call => call.args.at(-1) === "lcdg-staging-pipeline" && call.args.includes("run")).length, 1)
  const empty = await stagingData(checkout, ["--yes", "main"])
  assert.equal(empty.status, 0, empty.stderr)
  assert.notEqual(empty.copied, null)
  assert.deepEqual([named(empty.calls, "create"), named(empty.calls, "chown")], [[], []])
})

test("a pipeline that fails still gets its report, then fails staging-data.sh with its exit code", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const { status, stdout, stderr } = await stagingData(checkout, ["--yes", "main"], { copied: "yes", pipeline: [3] })
  assert.equal(status, 1)
  assert.match(stdout, new RegExp(`current version: ${VERSION}`))
  assert.match(stderr, /the pipeline exited with 3/)
})

const pipelineRuns = (calls: readonly Call[]) => docker(calls).filter(call => call.args.at(-1) === "lcdg-staging-pipeline" && call.args.includes("run"))

test("a lock of the staging's data that no running staging pipeline holds, left by a run killed before it could release it, is shown, removed as the pipeline's user once confirmed, and the pipeline runs again", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const { status, stdout, stderr, calls } = await stagingData(checkout, ["--yes", "main"], { copied: "yes", pipeline: [4, 0] })
  assert.equal(status, 0, stderr)
  assert.equal(pipelineRuns(calls).length, 2)
  assert.match(stdout, new RegExp(`yet ${STAGING_DATA}/v2/\\.lock is held by \\{"pid":1,"host":"4f2a9c1b7e30","since":"2026-12-04T03:00:00\\.000Z"\\}: a run killed`))
  const ps = named(calls, "ps")[0]?.args ?? []
  assert.deepEqual(ps.filter((_, index) => ps[index - 1] === "--filter"), [`label=com.docker.compose.project=${PROJECT}`, "label=com.docker.compose.service=lcdg-staging-pipeline"])
  const removal = named(calls, "rm")[0]?.args ?? []
  assert.deepEqual([valueAfter(removal, "--volume"), valueAfter(removal, "--user"), valueAfter(removal, "--network"), removal.slice(-2).join(" ")], [`${STAGING_DATA}:/data`, "10002:10002", "none", "rm /data/v2/.lock"])
  assert.ok(writesOf(stderr).includes(`docker ${shown(removal)}`), stderr)
  const sent = docker(calls).map(call => call.args)
  const run = (args: readonly string[]) => args.at(-1) === "lcdg-staging-pipeline" && args.includes("run")
  const at = [sent.findIndex(run), sent.indexOf(ps), sent.findIndex(args => args.join(" ").endsWith("cat /data/v2/.lock")), sent.indexOf(removal), sent.findLastIndex(run)]
  assert.ok(at.every((index, i) => index >= 0 && (i === 0 || index > (at[i - 1] ?? 0))), JSON.stringify(at))
})

test("a lock held by a staging pipeline still running is left alone and stops staging-data.sh, naming its container; a pipeline that fails otherwise is not run again", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const running = await stagingData(checkout, ["--yes", "main"], { copied: "yes", pipeline: [4, 0], running: "9d3e1f2a4b5c\n" })
  assert.equal(running.status, 1)
  assert.match(running.stderr, new RegExp(`another run of the staging's pipeline holds ${STAGING_DATA}/v2/\\.lock, in the container 9d3e1f2a4b5c: run staging-data\\.sh again once it has ended`))
  assert.equal(pipelineRuns(running.calls).length, 1)
  assert.deepEqual(docker(running.calls).filter(call => call.args.includes("rm")), [])
  const failed = await stagingData(checkout, ["--yes", "main"], { copied: "yes", pipeline: [3, 0] })
  assert.equal(failed.status, 1)
  assert.equal(pipelineRuns(failed.calls).length, 1)
  assert.deepEqual(named(failed.calls, "ps"), [])
})

test("every docker command of staging-data.sh is shown with its values before it runs", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const { status, stderr, calls } = await stagingData(checkout, ["--yes", "main"], { volume: "absent" })
  assert.equal(status, 0, stderr)
  const commands = stderr.split("\n").flatMap(line => (line.startsWith("  $ ") ? [line.slice(4)] : []))
  for (const { args } of docker(calls)) assert.ok(commands.some(command => command.includes(`docker ${shown(args)}`)), shown(args))
})
