import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import type { DataVersion } from "../../web/src/data/version.ts"
import type { SideLegend } from "../../web/src/layout/sideLegend.ts"
import { PLACE, SEAT } from "../../web/src/sources/shapes.ts"
import { DATA, ORIGIN, RENDER, SHA } from "./fixture.test.ts"
import { clientId } from "./client.ts"
import { createLegends, drawLegend, VISITOR, type Asker } from "./legends.ts"
import { answerPage, type PageAnswer, type PageSite } from "./page.ts"
import { renderQueue } from "./queue.ts"
import type { Releases } from "./releases.ts"
import { parseTemplate } from "./tags.ts"

const TEMPLATE = parseTemplate(readFileSync(new URL("../../web/index.html", import.meta.url), "utf8"))
const ROBOT: Asker = { kind: "linkPreview", client: clientId("192.0.2.1") }

function siteLogging(logFailed: (version: DataVersion, reason: string) => void = () => undefined): PageSite {
  const queue = renderQueue<SideLegend | null>({ concurrency: 1, capacity: 12, perClient: 2, timeoutMs: 30_000 })
  return { template: TEMPLATE, origin: ORIGIN, render: RENDER, legends: createLegends({ queue, draw: drawLegend, waitMs: 30_000, kept: 100, logFailed }) }
}

const SITE = siteLogging()
const READY: Releases = { kind: "ready", current: { version: SHA, data: DATA }, previous: null }

function answer(rawQuery: string | null, releases = READY, asker = ROBOT): Promise<PageAnswer> {
  return answerPage(rawQuery, releases, SITE, asker)
}

async function page(rawQuery: string | null, asker = ROBOT): Promise<string> {
  const answered = await answer(rawQuery, READY, asker)
  assert.ok(answered.kind === "page", `${rawQuery ?? "no query"} should be served`)
  return answered.html
}

function tag(html: string, key: string): string | undefined {
  return new RegExp(`<meta property="${key}" content="([^"]*)" />`).exec(html)?.[1]
}

test("a link in canonical form is served with its own full URL and its image, named by data version and render", async () => {
  const html = await page("vote=VTANR5L17V1&color=vote&deputy=PA720892")
  assert.equal(tag(html, "og:url"), "https://lcdg.kxv.fr/?vote=VTANR5L17V1&amp;color=vote&amp;deputy=PA720892")
  assert.equal(tag(html, "og:image")?.replace(/[0-9a-f]{64}/, "<hash>"), `https://lcdg.kxv.fr/og/d14b3767011d709e9565eeab3af97ca1ad57650a/${RENDER}/<hash>.jpg?vote=VTANR5L17V1&amp;color=vote&amp;deputy=PA720892`)
  assert.equal(tag(html, "og:title"), "Mathilde Panot · La motion de censure déposée par M. Boris Vallaud, Mme Mathilde Panot et 188 de leurs collègues.")
  assert.equal(tag(await page(null), "og:url"), "https://lcdg.kxv.fr/")
})

test("a link in another order, with defaults, unknown parameters or an empty query is sent once to its canonical form, which is then served", async () => {
  const cases: readonly (readonly [string | null, string])[] = [
    ["deputy=PA720892&vote=VTANR5L17V1", "/?vote=VTANR5L17V1&color=vote&deputy=PA720892"],
    ["vote=VTANR5L17V1&color=vote&deputy=PA720892&fbclid=abc", "/?vote=VTANR5L17V1&color=vote&deputy=PA720892"],
    ["color=deputies/init.csv:group&layout=hemicycle&showPic=false", "/"],
    ["", "/"],
    ["deputy=PA0&title=true", "/"],
    ["clean=true&vote=VTANR5L17V242", "/?vote=VTANR5L17V242&color=vote&clean=true"],
    ["title=true&clean=true", "/?clean=true&title=true"],
    ["clean=capture&title=true&showPic=true", "/?showPic=true&clean=capture"],
  ]
  for (const [rawQuery, location] of cases) {
    assert.deepEqual(await answer(rawQuery), { kind: "redirect", location }, rawQuery ?? "no query")
    await page(location === "/" ? null : location.slice(2))
  }
})

test("a map link is served on data with the map, titled by its phrase, and sent to the hemicycle on data without it", async () => {
  const withMap: Releases = { kind: "ready", current: { version: SHA, data: { ...DATA, positions: [SEAT, PLACE] } }, previous: null }
  assert.deepEqual(await answer("chart=place&layout=map", withMap), { kind: "redirect", location: "/?layout=map" })
  const served = await answer("layout=map", withMap)
  assert.ok(served.kind === "page")
  assert.equal(tag(served.html, "og:title"), "Groupe politique en couleur · Circonscription sur la carte")
  assert.equal(tag(served.html, "og:url"), "https://lcdg.kxv.fr/?layout=map")
  assert.match(tag(served.html, "og:image") ?? "", /\.jpg\?layout=map$/)
  assert.deepEqual(await answer("layout=map"), { kind: "redirect", location: "/" })
})

test("a v1 link is sent in one redirect to the v2 view it showed, which is then served", async () => {
  assert.deepEqual(await answer("layout=perage&color=age&showPic=true"), { kind: "redirect", location: "/?color=deputies%2Finit.csv%3Aage&chart=deputies%2Finit.csv%3Aage&showPic=true" })
  assert.equal(tag(await page("color=deputies%2Finit.csv%3Aage&chart=deputies%2Finit.csv%3Aage&showPic=true"), "og:url"), "https://lcdg.kxv.fr/?color=deputies%2Finit.csv%3Aage&amp;chart=deputies%2Finit.csv%3Aage&amp;showPic=true")
})

test("an embed or capture link keeps its switch, while its tags point at the full site's view", async () => {
  const html = await page("vote=VTANR5L17V242&color=vote&clean=true&title=true")
  assert.equal(tag(html, "og:url"), "https://lcdg.kxv.fr/?vote=VTANR5L17V242&amp;color=vote")
  assert.match(tag(html, "og:image") ?? "", /\.jpg\?vote=VTANR5L17V242&amp;color=vote$/)
})

test("a link with photos keeps them in its URL, and shares the image of the same view without them", async () => {
  const html = await page("vote=VTANR5L17V1&color=vote&showPic=true")
  assert.equal(tag(html, "og:url"), "https://lcdg.kxv.fr/?vote=VTANR5L17V1&amp;color=vote&amp;showPic=true")
  assert.equal(tag(html, "og:image"), tag(await page("vote=VTANR5L17V1&color=vote"), "og:image"))
})

test("a scrutin the data does not hold keeps its URL but gets the generic image, described by the generic view's texts, and is not drawn ahead", async () => {
  const answered = await answer("vote=VTANR5L17V999999&color=vote")
  assert.ok(answered.kind === "page")
  assert.equal(tag(answered.html, "og:image"), "https://lcdg.kxv.fr/og/fallback.jpg")
  assert.equal(tag(answered.html, "og:url"), "https://lcdg.kxv.fr/?vote=VTANR5L17V999999&amp;color=vote")
  const generic = await page(null)
  for (const key of ["og:title", "og:description", "og:image:alt"]) assert.equal(tag(answered.html, key), tag(generic, key), key)
  assert.equal(tag(answered.html, "og:title"), "Groupe politique en couleur · Siège en hémicycle")
  assert.equal(answered.prerender, null)
  const known = await answer("vote=VTANR5L17V1&color=vote")
  assert.ok(known.kind === "page")
  assert.equal(known.prerender?.view.query, "vote=VTANR5L17V1&color=vote")
})

test("a vote kept but not shown keeps its URL, and its tags and image are those of the view without it, even for a scrutin the data does not hold", async () => {
  assert.deepEqual(await answer("color=deputies/init.csv:group&vote=VTANR5L17V1"), { kind: "redirect", location: "/?vote=VTANR5L17V1&color=deputies%2Finit.csv%3Agroup" })
  const without = await page("color=deputies%2Finit.csv%3Aage&deputy=PA720892")
  for (const scrutin of ["VTANR5L17V1", "VTANR5L17V999999"]) {
    const query = `vote=${scrutin}&color=deputies%2Finit.csv%3Aage&deputy=PA720892`
    const answered = await answer(query)
    assert.ok(answered.kind === "page", scrutin)
    assert.equal(tag(answered.html, "og:url"), `https://lcdg.kxv.fr/?${query.replaceAll("&", "&amp;")}`)
    for (const key of ["og:title", "og:description", "og:image", "og:image:alt"]) assert.equal(tag(answered.html, key), tag(without, key), `${scrutin} ${key}`)
    assert.equal(answered.prerender?.view.query, query)
  }
})

test("a shared view is described by its result, then the counts its figure shows, as the site's legend gives them", async () => {
  const html = await page("vote=VTANR5L17V242&color=vote")
  const description = "Adopté · 2 pour, 1 contre, 1 abstention, 1 non-votant · Scrutin public ordinaire du 4 novembre 2024 · Vote n° 242 en couleur · Siège en hémicycle"
  assert.equal(tag(html, "og:description"), description)
  assert.match(html, new RegExp(`<meta name="description" content="${description}" />`))
  assert.equal(tag(await page(null), "og:description"), "1 LFI-NFP, 1 LIOT, 1 RN, 1 siège sans député · Les députés de l&#39;Assemblée nationale · Données au 10 octobre 2026")
})

test("a visitor's page is described without counts until a link preview robot has had them read for that view", async () => {
  const query = "vote=VTANR5L17V242&color=vote&deputy=PA720892"
  const described = "Scrutin public ordinaire du 4 novembre 2024 · Vote n° 242 en couleur · Siège en hémicycle"
  assert.equal(tag(await page(query, VISITOR), "og:description"), `Adopté · ${described}`)
  const counted = tag(await page(query), "og:description")
  assert.notEqual(counted, `Adopté · ${described}`)
  assert.equal(tag(await page(query, VISITOR), "og:description"), counted)
})

test("a version whose figure cannot be read is still described, without counts, and the failure is logged with its version", async () => {
  const logged: string[] = []
  const broken: Releases = { kind: "ready", current: { version: SHA, data: { ...DATA, figure: () => Promise.reject(new Error("deputies/values/group.csv: HTTP 404")) } }, previous: null }
  const answered = await answerPage("vote=VTANR5L17V242&color=vote", broken, siteLogging((version, reason) => logged.push(`${version} ${reason}`)), ROBOT)
  assert.ok(answered.kind === "page")
  assert.equal(tag(answered.html, "og:description"), "Adopté · Scrutin public ordinaire du 4 novembre 2024 · Vote n° 242 en couleur · Siège en hémicycle")
  assert.deepEqual(logged, [`${SHA} deputies/values/group.csv: HTTP 404`])
})

test("before the first data version is known, any link gets the page with its static tags and no redirect", async () => {
  assert.deepEqual(await answer("utm_source=x&vote=VTANR5L17V1", { kind: "starting" }), { kind: "page", html: TEMPLATE.plain, prerender: null })
})

export const unproven: readonly unknown[] = [
  // @ts-expect-error the tags are built on PUBLIC_ORIGIN once checked by publicOrigin, never on a request's Host
  answerPage(null, READY, { ...SITE, origin: "http://evil.example" }, ROBOT),
]
