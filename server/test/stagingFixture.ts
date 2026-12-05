import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { appendFile, chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { promisify } from "node:util"

export const SCRIPT = "server/deploy/deploy-staging.sh"
export const DATA_SCRIPT = "server/deploy/staging-data.sh"
export const DATA_COPY = "server/deploy/staging-data-copy.sh"
export const DATA_REPORT = "server/deploy/stagingDataReport.ts"
export const STAGING_COMPOSE = "server/deploy/docker-compose.staging.yml"
const SOURCES = ["server/deploy/confirm.sh", SCRIPT, DATA_SCRIPT, DATA_COPY, DATA_REPORT, STAGING_COMPOSE] as const
const EXECUTABLES = [SCRIPT, DATA_SCRIPT] as const
const sourceOf = (path: string) => readFile(new URL(`../../${path}`, import.meta.url), "utf8")
export const TOKEN = "tk_not_a_real_token"
export const KEY = "sk-ant-not-a-real-key-0123456789"
export const CHECKOUT_EDIT = "# the staging compose file of the checkout's HEAD\n"
export const BRANCH_EDIT = "# a branch's own staging compose file\n"
export const UNCOMMITTED = "# edited in the checkout, never committed\n"

// Each test file removes it once done.
export const scratch = await mkdtemp(join(tmpdir(), "server-staging-"))

export const GIT_ENV = {
  PATH: process.env.PATH ?? "",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
}

export async function git(repo: string, ...args: readonly string[]): Promise<string> {
  const { stdout } = await promisify(execFile)("git", ["-C", repo, ...args], { env: GIT_ENV })
  return stdout.trim()
}

export async function put(repo: string, path: string, content: string): Promise<void> {
  await mkdir(dirname(join(repo, path)), { recursive: true })
  await writeFile(join(repo, path), content)
}

export async function commitAll(checkout: string, message: string): Promise<string> {
  await git(checkout, "add", ".")
  await git(checkout, "commit", "--quiet", "-m", message)
  return git(checkout, "rev-parse", "HEAD")
}

export type Repository = { readonly checkout: string; readonly beforeServer: string; readonly beforeStaging: string; readonly main: string; readonly branch: string; readonly head: string }

// Origin's main: a commit older than server/ and pipeline/, one older than the staging files, then this repository's; a branch on top of
// it with a staging compose file of its own. The checkout is on a third branch of origin, whose staging compose file differs from both.
export async function repository(): Promise<Repository> {
  const repo = await mkdtemp(join(scratch, "repo-"))
  const checkout = join(repo, "checkout")
  await git(repo, "init", "--quiet", "--bare", "--initial-branch=main", "origin.git")
  await git(repo, "init", "--quiet", "--initial-branch=main", "checkout")
  await git(checkout, "remote", "add", "origin", join(repo, "origin.git"))
  await put(checkout, "docs/notes.md", "")
  const beforeServer = await commitAll(checkout, "before server/")
  for (const path of ["server/deploy/Dockerfile", "server/src/checkData.ts", "server/src/main.ts", "web/src/main.tsx", "pipeline/deploy/Dockerfile", "pipeline/src/main.ts"]) await put(checkout, path, path)
  await put(checkout, "web/.gitignore", "dist\n")
  const beforeStaging = await commitAll(checkout, "before staging")
  for (const path of SOURCES) await put(checkout, path, await sourceOf(path))
  for (const path of EXECUTABLES) await chmod(join(checkout, path), 0o755)
  const main = await commitAll(checkout, "staging")
  await git(checkout, "push", "--quiet", "origin", "main")
  await git(checkout, "switch", "--quiet", "-c", "branch")
  await put(checkout, "server/src/main.ts", "on a branch")
  await put(checkout, "pipeline/src/main.ts", "on a branch")
  await appendFile(join(checkout, STAGING_COMPOSE), BRANCH_EDIT)
  const branch = await commitAll(checkout, "branch")
  await git(checkout, "push", "--quiet", "origin", "branch")
  await git(checkout, "switch", "--quiet", "-c", "staging", main)
  await appendFile(join(checkout, STAGING_COMPOSE), CHECKOUT_EDIT)
  const head = await commitAll(checkout, "the checkout's staging compose file")
  await git(checkout, "push", "--quiet", "origin", "staging")
  return { checkout, beforeServer, beforeStaging, main, branch, head }
}

// The first lines of each fake tool: it appends its call to $FAKE_LOG, with the variables the scripts must or must not pass on.
export const RECORD = `const { appendFileSync } = require("node:fs")
const args = process.argv.slice(2)
const env = name => process.env[name] ?? null
appendFileSync(process.env.FAKE_LOG, JSON.stringify({ tool: require("node:path").basename(process.argv[1]), args, token: env("NTFY_TOKEN"), key: env("ANTHROPIC_API_KEY"), tag: env("LCDG_TAG"), liveOrigin: env("LIVE_ORIGIN") }) + "\\n")
`

export type Call = { readonly tool: string; readonly args: readonly string[]; readonly token: string | null; readonly key: string | null; readonly tag: string | null; readonly liveOrigin: string | null }

function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === "string")
}

export function callOf(line: string): Call {
  const parsed: unknown = JSON.parse(line)
  assert.ok(typeof parsed === "object" && parsed !== null && "tool" in parsed && "args" in parsed && "token" in parsed && "key" in parsed && "tag" in parsed && "liveOrigin" in parsed, line)
  const { tool, args, token, key, tag, liveOrigin } = parsed
  assert.ok(typeof tool === "string" && isStrings(args) && (token === null || typeof token === "string") && (key === null || typeof key === "string"), line)
  assert.ok((tag === null || typeof tag === "string") && (liveOrigin === null || typeof liveOrigin === "string"), line)
  return { tool, args, token, key, tag, liveOrigin }
}

export const valueAfter = (args: readonly string[], option: string) => args[args.indexOf(option) + 1] ?? ""

// As the scripts' shell_words shows a command.
export const shown = (args: readonly string[]) => args.map(arg => (/^[A-Za-z0-9_./:=@%+,-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`)).join(" ")

// The file as `docker compose config` resolves it, with the services of these profiles besides those up starts.
export async function resolved(file: string, ...profiles: readonly string[]): Promise<unknown> {
  // DOCKER_HOST leads nowhere: compose resolves the file alone, whichever Docker context is current.
  const { stdout } = await promisify(execFile)("docker", ["compose", "-f", new URL(`../deploy/${file}`, import.meta.url).pathname, ...profiles.flatMap(profile => ["--profile", profile]), "config", "--format", "json"], {
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", DOCKER_HOST: "unix:///nonexistent.sock", NTFY_TOKEN: TOKEN, ANTHROPIC_API_KEY: KEY, LCDG_TAG: "0123456789ab" },
  })
  return JSON.parse(stdout)
}

export function field(value: unknown, ...path: readonly string[]): unknown {
  return path.reduce<unknown>((inner, key) => {
    assert.ok(typeof inner === "object" && inner !== null && key in inner, `no ${key} in ${JSON.stringify(inner)}`)
    return new Map<string, unknown>(Object.entries(inner)).get(key)
  }, value)
}

export const optional = (value: unknown, key: string): unknown => (typeof value === "object" && value !== null ? new Map<string, unknown>(Object.entries(value)).get(key) : undefined)

export function entries(value: unknown): readonly (readonly [string, unknown])[] {
  assert.ok(typeof value === "object" && value !== null, JSON.stringify(value))
  return Object.entries(value)
}

export function items(value: unknown): readonly unknown[] {
  assert.ok(Array.isArray(value), JSON.stringify(value))
  return value
}

export const services = (config: unknown) => entries(field(config, "services"))
export const imageName = (service: unknown) => String(field(service, "image")).replace(/:[^:/]*$/, "")
export const mountsOf = (service: unknown) => items(optional(service, "volumes") ?? [])

export const STAGING = await resolved("docker-compose.staging.yml")
export const STAGING_DATA_PROFILE = "data"
export const STAGING_ALL = await resolved("docker-compose.staging.yml", STAGING_DATA_PROFILE)
export const PRODUCTION = await resolved("docker-compose.yml")
export const PROJECT = String(field(STAGING, "name"))
export const PRODUCTION_PROJECT = String(field(PRODUCTION, "name"))
export const PRODUCTION_DATA = String(field(PRODUCTION, "volumes", "data", "name"))
export const STAGING_DATA = String(field(STAGING, "volumes", "data", "name"))
