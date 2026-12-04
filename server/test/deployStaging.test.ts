import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { appendFile, chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { after, test } from "node:test"
import {
  BRANCH_EDIT, type Call, callOf, CHECKOUT_EDIT, commitAll, entries, field, git, GIT_ENV, imageName, items, KEY, mountsOf, optional, PRODUCTION, PRODUCTION_DATA,
  PRODUCTION_PROJECT, PROJECT, put, RECORD, type Repository, repository, scratch, SCRIPT, services, shown, STAGING, STAGING_ALL, STAGING_COMPOSE, STAGING_DATA,
  STAGING_DATA_PROFILE, TOKEN, UNCOMMITTED, valueAfter,
} from "./stagingFixture.ts"

after(() => rm(scratch, { recursive: true, force: true }))

const BUILT_FRONT = "the front npm run build writes"

type Fake = { readonly volume?: "absent"; readonly checkData?: "fails"; readonly health?: "ready on the 4th read" | "never ready"; readonly robots?: "absent"; readonly live?: "fails" }

// On the build, the files of the context compose sends: the folder two levels above the compose file, as the file says.
const FAKE_DOCKER = `#!/usr/bin/env node
${RECORD}
const { readdirSync, readFileSync, writeFileSync } = require("node:fs")
const { dirname, join, resolve } = require("node:path")
const line = args.join(" ")
const files = (folder, prefix) => readdirSync(folder, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? files(join(folder, entry.name), prefix + entry.name + "/") : [[prefix + entry.name, readFileSync(join(folder, entry.name), "utf8")]])
if (args.at(-1) === "build") {
  const context = resolve(dirname(args[args.indexOf("--file") + 1]), "../..")
  writeFileSync(process.env.FAKE_BUILT, JSON.stringify({ context, files: Object.fromEntries(files(context, "")) }))
}
if (line.includes("volume inspect") && process.env.FAKE_VOLUME === "absent") process.exit(1)
if (line.includes("checkData.ts") && process.env.FAKE_CHECK_DATA === "fails") process.exit(1)
`

const FAKE_NPM = `#!/usr/bin/env node
${RECORD}
const prefix = args[args.indexOf("--prefix") + 1]
if (args.includes("build")) {
  require("node:fs").mkdirSync(prefix + "/dist", { recursive: true })
  require("node:fs").writeFileSync(prefix + "/dist/index.html", ${JSON.stringify(BUILT_FRONT)})
}
if (args.includes("test:live") && process.env.FAKE_LIVE === "fails") process.exit(1)
`

const FAKE_CURL = `#!/usr/bin/env node
${RECORD}
const health = process.env.FAKE_HEALTH
const reads = require("node:fs").readFileSync(process.env.FAKE_LOG, "utf8").split("\\n").filter(line => line.includes("/healthz")).length
const ready = health === "" || (health === "ready on the 4th read" && reads >= 4)
if (!args.includes("--dump-header")) process.stdout.write(JSON.stringify({ status: "ok", data: ready ? "ready" : "loading" }))
else process.stdout.write("HTTP/2 200\\r\\ncontent-type: text/html\\r\\n" + (process.env.FAKE_ROBOTS === "absent" ? "" : "x-robots-tag: noindex, nofollow\\r\\n") + "\\r\\n")
`

const FAKE_SLEEP = `#!/usr/bin/env node
${RECORD}`

type Build = { readonly context: string; readonly files: ReadonlyMap<string, string> }

function buildOf(text: string): Build {
  const parsed: unknown = JSON.parse(text)
  assert.ok(typeof parsed === "object" && parsed !== null && "context" in parsed && "files" in parsed && typeof parsed.context === "string", text)
  const { context, files } = parsed
  assert.ok(typeof files === "object" && files !== null, text)
  const entries = Object.entries(files)
  assert.ok(entries.every(([, content]) => typeof content === "string"), text)
  return { context, files: new Map(entries.map(([path, content]) => [path, String(content)])) }
}

type Run = { readonly status: number | null; readonly stdout: string; readonly stderr: string; readonly calls: readonly Call[]; readonly build: Build | null }

// The checkout's deploy-staging.sh, in a session of its own (no terminal), against git itself and fake docker, npm, curl and sleep; the
// shell exports the ntfy token and the Anthropic key, which their files hold too.
async function deployStaging(checkout: string, args: readonly string[], fake: Fake = {}, env: Readonly<Record<string, string>> = {}): Promise<Run> {
  const run = await mkdtemp(join(scratch, "run-"))
  const bin = join(run, "bin")
  await mkdir(bin)
  await put(run, "home/.config/ntfy/lcdg_pipeline-token", TOKEN)
  await put(run, "home/.config/anthropic/lcdg_pipeline-key", `${KEY}\n`)
  for (const [name, script] of Object.entries({ docker: FAKE_DOCKER, npm: FAKE_NPM, curl: FAKE_CURL, sleep: FAKE_SLEEP })) {
    await writeFile(join(bin, name), script)
    await chmod(join(bin, name), 0o755)
  }
  const log = join(run, "calls.jsonl")
  const built = join(run, "built.json")
  await writeFile(log, "")
  const child = spawn(join(checkout, SCRIPT), args, {
    detached: true,
    env: {
      ...GIT_ENV,
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      HOME: join(run, "home"),
      TMPDIR: run,
      NTFY_TOKEN: TOKEN,
      ANTHROPIC_API_KEY: KEY,
      FAKE_LOG: log,
      FAKE_BUILT: built,
      FAKE_VOLUME: fake.volume ?? "",
      FAKE_CHECK_DATA: fake.checkData ?? "",
      FAKE_HEALTH: fake.health ?? "",
      FAKE_ROBOTS: fake.robots ?? "",
      FAKE_LIVE: fake.live ?? "",
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  })
  let [stdout, stderr] = ["", ""]
  child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()))
  child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()))
  const status = await new Promise<number | null>(resolve => child.once("close", resolve))
  const calls = (await readFile(log, "utf8")).split("\n").filter(Boolean).map(callOf)
  return { status, stdout, stderr, calls, build: existsSync(built) ? buildOf(await readFile(built, "utf8")) : null }
}

const docker = (calls: readonly Call[]) => calls.filter(call => call.tool === "docker").map(call => call.args.join(" "))

const labelsOf = (service: unknown) => new Map(entries(typeof service === "object" && service !== null && "labels" in service ? service.labels : {}).map(([key, value]) => [key, String(value)]))
const labels = (config: unknown) => new Map(services(config).flatMap(([, service]) => [...labelsOf(service)]))
const traefikNames = (config: unknown) => new Set([...labels(config).keys()].flatMap(key => /^traefik\.http\.(routers|middlewares|services)\.([^.]+)\./.exec(key)?.slice(1, 3).join(" ") ?? []))
const ORIGIN = String(field(STAGING, "services", "lcdg-staging-server", "environment", "PUBLIC_ORIGIN"))

test("the staging shares no name with production on the box, but production's data volume: project, services, images, volumes, networks, Traefik routers, middlewares and services, those of the data profile included; its routers use only its own, and production routes none of its hosts", () => {
  assert.notEqual(PROJECT, PRODUCTION_PROJECT)
  const names = (config: unknown) => ({
    services: new Set(services(config).map(([name]) => name)),
    images: new Set(services(config).map(([, service]) => imageName(service))),
    volumes: new Set(entries(field(config, "volumes")).map(([, volume]) => String(field(volume, "name")))),
    networks: new Set(entries(field(config, "networks")).flatMap(([, network]) => (optional(network, "external") === true ? [] : [String(field(network, "name"))]))),
    traefik: traefikNames(config),
  })
  const [staging, production] = [names(STAGING_ALL), names(PRODUCTION)]
  for (const kind of ["services", "images", "volumes", "networks", "traefik"] as const) {
    assert.ok(staging[kind].size > 0, kind)
    assert.deepEqual([...staging[kind]].filter(name => production[kind].has(name)), kind === "volumes" ? [PRODUCTION_DATA] : [], kind)
  }
  const hosts = new Set([...labels(STAGING_ALL)].flatMap(([key, rule]) => (key.endsWith(".rule") ? Array.from(rule.matchAll(/Host\(`([^`]*)`\)/g), ([, host = ""]) => host) : [])))
  assert.deepEqual([...hosts], [new URL(ORIGIN).host])
  assert.deepEqual([...labels(PRODUCTION)].filter(([key, rule]) => key.endsWith(".rule") && [...hosts].some(host => rule.includes(`\`${host}\``))), [])
  const used = [...labels(STAGING_ALL)].flatMap(([key, value]) => {
    const [, kind] = /^traefik\.http\.routers\.[^.]+\.(middlewares|service)$/.exec(key) ?? []
    return kind === undefined ? [] : value.split(",").map(name => `${kind === "service" ? "services" : kind} ${name}`)
  })
  assert.ok(used.length > 0)
  assert.deepEqual(used.filter(name => !staging.traefik.has(name)), [])
})

const volumeNamed = (config: unknown, mount: unknown) => String(field(config, "volumes", String(field(mount, "source")), "name"))

test("the staging serves its own data volume read-only, reads production's only read-only and without network, to copy it, declares neither as its own, and runs every container read-only without capabilities", () => {
  assert.notEqual(STAGING_DATA, PRODUCTION_DATA)
  for (const volume of entries(field(STAGING_ALL, "volumes")).map(([, volume]) => volume).filter(volume => [STAGING_DATA, PRODUCTION_DATA].includes(String(field(volume, "name"))))) {
    assert.equal(field(volume, "external"), true, JSON.stringify(volume))
  }
  const started = services(STAGING).flatMap(([, service]) => mountsOf(service).map(mount => [volumeNamed(STAGING, mount), optional(mount, "read_only") === true]))
  assert.deepEqual(started.filter(([name]) => name === STAGING_DATA || name === PRODUCTION_DATA), [[STAGING_DATA, true]])
  const readers = services(STAGING_ALL).filter(([, service]) => mountsOf(service).some(mount => volumeNamed(STAGING_ALL, mount) === PRODUCTION_DATA))
  assert.ok(readers.length > 0)
  for (const [name, service] of readers) {
    for (const mount of mountsOf(service).filter(mount => volumeNamed(STAGING_ALL, mount) === PRODUCTION_DATA)) assert.equal(field(mount, "read_only"), true, name)
    assert.equal(optional(service, "network_mode"), "none", name)
  }
  for (const [name, service] of services(STAGING_ALL)) {
    assert.equal(field(service, "read_only"), true, name)
    assert.deepEqual(field(service, "cap_drop"), ["ALL"], name)
  }
})

test("the staging's pipeline runs only in the data profile, never with what up starts: never its scheduler nor a mirror, so no ntfy, without the ntfy token or the Anthropic key even when compose is given them, without new cutouts, at a lower CPU weight than production's pipeline", () => {
  const dockerfileOf = (service: unknown) => {
    const build = optional(service, "build")
    return build === undefined ? [] : [String(field(build, "dockerfile"))]
  }
  assert.deepEqual(new Set(services(STAGING).map(([, service]) => imageName(service))).size, 1)
  assert.deepEqual(services(STAGING).flatMap(([, service]) => dockerfileOf(service)), ["server/deploy/Dockerfile"])
  const productionPipeline = field(PRODUCTION, "services", "lcdg-pipeline")
  const pipelineImages = new Set(services(STAGING_ALL).flatMap(([, service]) => (dockerfileOf(service).includes(String(field(field(productionPipeline, "build"), "dockerfile"))) ? [imageName(service)] : [])))
  assert.equal(pipelineImages.size, 1)
  const pipelines = services(STAGING_ALL).filter(([, service]) => pipelineImages.has(imageName(service)))
  for (const [name, service] of pipelines) {
    assert.deepEqual(field(service, "profiles"), [STAGING_DATA_PROFILE], name)
    const command = items(field(service, "command")).map(String)
    assert.ok(command.every(arg => !/scheduled|scheduler|push-to-remote/.test(arg)), name)
    assert.ok(command.includes("src/main.ts") === command.includes("--skip-new-cutouts"), name)
    assert.ok(Number(field(service, "cpu_shares")) < Number(field(productionPipeline, "cpu_shares")), name)
  }
  assert.ok(pipelines.some(([, service]) => items(field(service, "command")).includes("src/main.ts")), "a service runs the pipeline")
  const text = JSON.stringify(STAGING_ALL)
  assert.ok(!text.includes(TOKEN) && !text.includes(KEY) && !text.includes("NTFY_TOKEN") && !text.includes("ANTHROPIC_API_KEY"))
})

test("every staging route answers the host of the origin the service writes in its links, and sets X-Robots-Tag: noindex, nofollow before any other middleware can answer", () => {
  const staging = labels(STAGING)
  const routers = [...staging.keys()].flatMap(key => /^traefik\.http\.routers\.([^.]+)\.rule$/.exec(key)?.[1] ?? [])
  assert.ok(routers.length > 0)
  for (const router of routers) {
    assert.ok(staging.get(`traefik.http.routers.${router}.rule`)?.startsWith(`Host(\`${new URL(ORIGIN).host}\`)`), router)
    const [first = ""] = (staging.get(`traefik.http.routers.${router}.middlewares`) ?? "").split(",")
    assert.equal(staging.get(`traefik.http.middlewares.${first}.headers.customresponseheaders.X-Robots-Tag`), "noindex, nofollow", router)
  }
})

test("without --run or --yes, with more than one commit, or with --run and no terminal, the staging deploy runs nothing", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  for (const args of [[], ["--deploy"], ["--yes", "main", "branch"], ["--yes", "--all"]]) {
    const { status, stderr, calls } = await deployStaging(checkout, args)
    assert.equal(status, 2, args.join(" "))
    assert.match(stderr, /^usage: server\/deploy\/deploy-staging\.sh --run\|--yes/, args.join(" "))
    assert.deepEqual(calls, [], args.join(" "))
  }
  const { status, stderr, calls } = await deployStaging(checkout, ["--run"])
  assert.equal(status, 1)
  assert.match(stderr, /no terminal/)
  assert.deepEqual(calls, [])
})

test("a commit no branch of origin holds now is refused before anything is built or sent: never pushed, held by origin only as a pull request's head or a tag, left by a branch deleted from origin, or when origin cannot be reached; so is a name for no commit, or a commit older than the service", { timeout: 60_000 }, async () => {
  const cases: readonly (readonly [string, RegExp, (repository: Repository) => Promise<readonly string[]>])[] = [
    ["never pushed", /no branch of origin holds [0-9a-f]{40}: push it first/, async ({ checkout }) => {
      await put(checkout, "server/src/main.ts", "committed, never pushed")
      await commitAll(checkout, "local")
      return ["--yes"]
    }],
    // GitHub keeps refs/pull/<n>/head for every pull request, a fork's or one whose branch is deleted.
    ["held by origin only as a pull request's head", /no branch of origin holds [0-9a-f]{40}: push it first/, async ({ checkout }) => {
      await put(checkout, "server/src/main.ts", "in a pull request")
      await commitAll(checkout, "pull request")
      await git(checkout, "push", "--quiet", "origin", "HEAD:refs/pull/1/head")
      return ["--yes"]
    }],
    ["held by origin only as a tag", /no branch of origin holds [0-9a-f]{40}: push it first/, async ({ checkout }) => {
      await put(checkout, "server/src/main.ts", "tagged")
      await commitAll(checkout, "tagged")
      await git(checkout, "tag", "--annotate", "--message=tagged", "only-a-tag")
      await git(checkout, "push", "--quiet", "origin", "refs/tags/only-a-tag")
      return ["--yes", "only-a-tag"]
    }],
    ["on a branch deleted from origin, its origin/ ref left here", /no branch of origin holds [0-9a-f]{40}: push it first/, async ({ checkout, branch }) => {
      await git(join(checkout, "..", "origin.git"), "branch", "--quiet", "-D", "branch")
      assert.equal(await git(checkout, "rev-parse", "refs/remotes/origin/branch"), branch)
      return ["--yes", "origin/branch"]
    }],
    ["origin unreachable", /could not list the branches of origin/, async ({ checkout }) => {
      await git(checkout, "remote", "set-url", "origin", join(checkout, "..", "nowhere.git"))
      return ["--yes"]
    }],
    ["a name for no commit", /no-such-branch names no commit here/, () => Promise.resolve(["--yes", "no-such-branch"])],
    ["older than the service", /has no server\/deploy\/Dockerfile or server\/src\/checkData\.ts/, ({ beforeServer }) => Promise.resolve(["--yes", beforeServer])],
  ]
  for (const [name, reason, make] of cases) {
    const repo = await repository()
    const { status, stderr, calls } = await deployStaging(repo.checkout, await make(repo))
    assert.equal(status, 1, name)
    assert.match(stderr, reason, name)
    assert.deepEqual(calls, [], name)
  }
})

test("this checkout's script, confirm.sh and staging compose file must be those of its HEAD, which a branch of origin holds, or nothing is built or sent: changed and not committed, staged or not, or committed and not pushed", { timeout: 60_000 }, async () => {
  const changed = /this checkout changed files staging takes from it, and no commit holds the change: commit and push it, or restore them/
  const cases: readonly (readonly [string, RegExp, (checkout: string) => Promise<unknown>])[] = [
    ["the staging compose file, not staged", changed, checkout => appendFile(join(checkout, STAGING_COMPOSE), UNCOMMITTED)],
    ["the staging compose file, staged", changed, async checkout => {
      await appendFile(join(checkout, STAGING_COMPOSE), UNCOMMITTED)
      await git(checkout, "add", STAGING_COMPOSE)
    }],
    ["the script", changed, checkout => appendFile(join(checkout, SCRIPT), UNCOMMITTED)],
    ["confirm.sh", changed, checkout => appendFile(join(checkout, "server/deploy/confirm.sh"), UNCOMMITTED)],
    ["the staging compose file, committed and not pushed", /no branch of origin holds this checkout's HEAD.*: push it first/, async checkout => {
      await appendFile(join(checkout, STAGING_COMPOSE), UNCOMMITTED)
      return commitAll(checkout, "not pushed")
    }],
  ]
  for (const [name, reason, make] of cases) {
    const { checkout, main } = await repository()
    await make(checkout)
    const { status, stderr, calls } = await deployStaging(checkout, ["--yes", main])
    assert.equal(status, 1, name)
    assert.match(stderr, reason, name)
    assert.deepEqual(calls, [], name)
  }
})

test("a commit any branch of origin holds deploys from its own files, not the checkout's, older than the staging files or not, with the staging compose file of the checkout's HEAD in place of its own, as the image tagged with it", { timeout: 60_000 }, async () => {
  const repo = await repository()
  const checkoutCompose = await git(repo.checkout, "show", `HEAD:${STAGING_COMPOSE}`)
  assert.ok(checkoutCompose.endsWith(CHECKOUT_EDIT.trim()) && !checkoutCompose.includes(BRANCH_EDIT.trim()))
  await put(repo.checkout, "server/src/main.ts", UNCOMMITTED)
  const image = imageName(field(STAGING, "services", "lcdg-staging-server"))
  const deploys = [[repo.head, ["--yes"]], [repo.main, ["--yes", "main"]], [repo.beforeStaging, ["--yes", repo.beforeStaging]], [repo.branch, ["--yes", repo.branch.slice(0, 7)]]] as const
  for (const [commit, args] of deploys) {
    const { status, stderr, calls, build } = await deployStaging(repo.checkout, args)
    assert.equal(status, 0, stderr)
    const committed = new Map<string, string>([["web/dist/index.html", BUILT_FRONT], [STAGING_COMPOSE, checkoutCompose]])
    for (const path of (await git(repo.checkout, "ls-tree", "-r", "--name-only", commit)).split("\n")) {
      if (path !== STAGING_COMPOSE) committed.set(path, await git(repo.checkout, "show", `${commit}:${path}`))
    }
    assert.deepEqual(new Map([...(build?.files ?? [])].map(([path, content]) => [path, content.trim()])), new Map([...committed].map(([path, content]) => [path, content.trim()])), commit)
    const tag = commit.slice(0, 12)
    assert.deepEqual(new Set(calls.filter(call => call.args.includes("compose")).map(call => call.tag)), new Set([tag]), commit)
    assert.ok(docker(calls).some(line => line.includes(` ${image}:${tag} node server/src/checkData.ts`)), commit)
  }
})

test("the staging deploy names only the staging project, through the staging compose file, whose start removes the containers of services the file no longer names, and never a volume but the staging's data, read-only, nor the pipeline", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const { status, stderr, calls } = await deployStaging(checkout, ["--yes"])
  assert.equal(status, 0, stderr)
  const sent = calls.filter(call => call.tool === "docker")
  const [up, ...laterUps] = sent.filter(call => call.args.includes("up"))
  assert.ok(up?.args.includes("--remove-orphans") && laterUps.length === 0, JSON.stringify(up))
  for (const { args } of sent) {
    const line = args.join(" ")
    if (args.includes("compose")) {
      assert.equal(valueAfter(args, "--project-name"), PROJECT, line)
      assert.ok(valueAfter(args, "--file").endsWith(`/${STAGING_COMPOSE}`), line)
    }
    assert.ok(!args.includes("-p") && !args.includes("-f") && !args.includes(PRODUCTION_PROJECT), line)
    assert.doesNotMatch(line, /pipeline|docker-compose\.yml|(^| )volume (?!inspect)|(^| )(down|rm|rmi|prune)( |$)/, line)
    for (const [index, arg] of args.entries()) if (arg === "--volume") assert.equal(args[index + 1], `${STAGING_DATA}:/data:ro`, line)
  }
})

test("the ntfy token and the Anthropic key, exported by the shell and kept in their files, reach no command and appear nowhere in the deploy's output", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const { status, stderr, calls } = await deployStaging(checkout, ["--yes"])
  assert.equal(status, 0, stderr)
  assert.ok(calls.length > 0)
  for (const call of calls) assert.deepEqual([call.token, call.key], [null, null], `${call.tool} ${call.args.join(" ")}`)
  assert.ok(!stderr.includes(TOKEN) && !stderr.includes(KEY))
})

test("the deploy's summary names what stays on the box: the image it built, and the staging's render cache volume as compose names it", { timeout: 60_000 }, async () => {
  const { checkout, head } = await repository()
  const { status, stdout, stderr } = await deployStaging(checkout, ["--yes"])
  assert.equal(status, 0, stderr)
  const summary = stdout.slice(stdout.lastIndexOf("== Summary"))
  const image = imageName(field(STAGING, "services", "lcdg-staging-server"))
  const cache = String(field(STAGING, "volumes", "cache", "name"))
  assert.ok(summary.includes(`(${image}:${head.slice(0, 12)})`) && summary.includes(`image ls ${image}`), summary)
  assert.ok(summary.includes(`the volume ${cache}, stays`) && summary.includes(`volume rm ${cache} `), summary)
})

test("every docker command is shown with its values before it runs, and only the image's build and the project's start are marked as writes", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const { status, stderr, calls } = await deployStaging(checkout, ["--yes"])
  assert.equal(status, 0, stderr)
  const lines = stderr.split("\n")
  const commands = lines.flatMap((line, index) => (line.startsWith("  $ ") ? [{ command: line.slice(4), write: lines[index + 1] === "WRITE (--yes): running" }] : []))
  for (const { args } of calls.filter(call => call.tool === "docker")) {
    assert.ok(commands.some(({ command }) => command.endsWith(`docker ${shown(args)}`)), shown(args))
  }
  const writes = commands.filter(({ write }) => write).map(({ command }) => command.split(" ").filter(word => word === "build" || word === "up"))
  assert.deepEqual(writes, [["build"], ["up"]])
})

test("a staging deploy stops before it starts anything when the staging's data volume is missing, or when the new image cannot serve its current data, checked without network and read-only, strictly unless LCDG_ALLOW_OLDER_VERSION=1", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const missing = await deployStaging(checkout, ["--yes"], { volume: "absent" })
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, new RegExp(`no volume ${STAGING_DATA} on abysshopper`))
  assert.deepEqual(missing.calls.filter(call => ["build", "up", "run"].some(command => call.args.includes(command))), [])
  const unreadable = await deployStaging(checkout, ["--yes"], { checkData: "fails" })
  assert.equal(unreadable.status, 1)
  assert.match(unreadable.stderr, new RegExp(`cannot serve the current version of ${STAGING_DATA}: the staging running stays`))
  assert.ok(unreadable.calls.some(call => call.args.at(-1) === "build"))
  assert.deepEqual(unreadable.calls.filter(call => call.args.includes("up")), [])
  for (const [env, flag] of [[{}, false], [{ LCDG_ALLOW_OLDER_VERSION: "0" }, false], [{ LCDG_ALLOW_OLDER_VERSION: "1" }, true]] as const) {
    const { status, calls } = await deployStaging(checkout, ["--yes"], {}, env)
    assert.equal(status, 0)
    const check = calls.find(call => call.args.includes("server/src/checkData.ts"))?.args ?? []
    assert.equal(check.at(-1), flag ? "--allow-older-version" : "server/src/checkData.ts", JSON.stringify(env))
    assert.ok(valueAfter(check, "--network") === "none" && check.includes("--read-only") && check.indexOf("run") < check.indexOf("--read-only"), check.join(" "))
    assert.ok(calls.findIndex(call => call.args.includes("server/src/checkData.ts")) < calls.findIndex(call => call.args.includes("up")))
  }
})

test("the deploy reads the health of the origin every 2 s until its data version has loaded, then goes on, and fails once 2 minutes have passed without it", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const reads = (calls: readonly Call[]) => calls.filter(call => call.tool === "curl" && call.args.at(-1) === `${ORIGIN}/healthz`).length
  const slept = (calls: readonly Call[]) => calls.filter(call => call.tool === "sleep").map(call => Number(call.args.join(" ")))
  const late = await deployStaging(checkout, ["--yes"], { health: "ready on the 4th read" })
  assert.equal(late.status, 0, late.stderr)
  assert.equal(reads(late.calls), 4)
  assert.deepEqual(slept(late.calls), [2, 2, 2])
  assert.ok(late.stdout.includes(`ok    ${ORIGIN}/healthz`), late.stdout)
  const never = await deployStaging(checkout, ["--yes"], { health: "never ready" })
  assert.equal(never.status, 1)
  assert.ok(never.stdout.includes(`FAIL  ${ORIGIN}/healthz`), never.stdout)
  assert.match(never.stderr, /1 check\(s\) failed/)
  const waited = slept(never.calls).reduce((total, seconds) => total + seconds, 0)
  assert.ok(waited > 110 && waited <= 120, String(waited))
  assert.ok(never.calls.some(call => call.tool === "npm" && call.args.includes("test:live")), "the checks after it still run")
})

test("the deploy checks from outside the origin the service writes, with the commit's own live test, and fails when an answer lacks X-Robots-Tag or that test fails", { timeout: 60_000 }, async () => {
  const { checkout } = await repository()
  const passing = await deployStaging(checkout, ["--yes"])
  assert.equal(passing.status, 0, passing.stderr)
  const probed = passing.calls.filter(call => call.tool === "curl").map(call => call.args.at(-1) ?? "")
  assert.ok(probed.includes(`${ORIGIN}/healthz`) && probed.includes(`${ORIGIN}/`) && probed.includes(`${ORIGIN}/data/v2/current.json`), probed.join(" "))
  assert.ok(probed.every(url => url.startsWith(`${ORIGIN}/`)), probed.join(" "))
  const live = passing.calls.filter(call => call.tool === "npm" && call.args.includes("test:live"))
  assert.deepEqual(live.map(call => [valueAfter(call.args, "--prefix"), call.liveOrigin]), [[join(passing.build?.context ?? "", "server"), ORIGIN]])
  assert.doesNotMatch(passing.stdout, /^FAIL/m)
  const failing: readonly (readonly [Fake, readonly string[]])[] = [
    [{ robots: "absent" }, [`FAIL  ${ORIGIN}/: X-Robots-Tag`, `FAIL  ${ORIGIN}/data/v2/current.json: X-Robots-Tag`]],
    [{ live: "fails" }, ["FAIL  the live test"]],
  ]
  for (const [fake, failures] of failing) {
    const { status, stdout, stderr } = await deployStaging(checkout, ["--yes"], fake)
    assert.equal(status, 1, JSON.stringify(fake))
    assert.match(stderr, new RegExp(`${failures.length} check\\(s\\) failed`))
    for (const failure of failures) assert.ok(stdout.includes(failure), `${failure} in ${stdout}`)
  }
})
