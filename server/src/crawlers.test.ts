import assert from "node:assert/strict"
import { test } from "node:test"
import { readFileSync } from "node:fs"
import { isLinkPreviewCrawler, LINK_PREVIEW_AGENT_PATTERN } from "./crawlers.ts"

test("the link preview robots of the networks are recognised by their user agent, browsers and search engines are not", () => {
  for (const agent of [
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "Twitterbot/1.0",
    "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
    "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
    "WhatsApp/2.23.20.0",
    "Mozilla/5.0 (compatible; Bluesky Cardyb/1.1; +mailto:support@bsky.app)",
    "http.rb/5.2.0 (Mastodon/4.3.2; +https://mastodon.social/)",
    "TelegramBot (like TwitterBot)",
  ])
    assert.equal(isLinkPreviewCrawler(agent), true, agent)
  for (const agent of [
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "curl/8.7.1",
    "",
    undefined,
  ])
    assert.equal(isLinkPreviewCrawler(agent), false, agent)
})

type Router = { readonly name: string; readonly rule: string; readonly priority: number; readonly rateLimits: string }

// As Traefik reads them from the labels: a router without a priority ranks by its rule's length.
function routersOf(file: string): readonly Router[] {
  const compose = readFileSync(new URL(`../deploy/${file}`, import.meta.url), "utf8")
  const label = (key: string) => new RegExp(`traefik\\.http\\.${key.replaceAll(".", "\\.")}=(.*)`).exec(compose)?.[1]
  const names = [...new Set([...compose.matchAll(/traefik\.http\.routers\.([^.]+)\./g)].map(([, name]) => name ?? ""))]
  return names.map(name => {
    const rule = label(`routers.${name}.rule`) ?? assert.fail(`${name} has no rule`)
    const middlewares = (label(`routers.${name}.middlewares`) ?? "").split(",")
    const rateLimits = middlewares.filter(middleware => Number(label(`middlewares.${middleware}.ratelimit.average`) ?? 0) > 0).join(",")
    return { name, rule, priority: Number(label(`routers.${name}.priority`) ?? rule.length), rateLimits }
  })
}

const PRODUCTION_REDIRECT_OF_STAGING = "Host(`lcdg.kxv.fr`)"

const SITES: readonly { readonly host: string; readonly routers: readonly Router[] }[] = [
  { host: "cour-des-grands.fr", routers: routersOf("docker-compose.yml") },
  // Production redirected lcdg.kxv.fr until it was deployed without that router: the staging's routes must win over it meanwhile.
  {
    host: "lcdg.kxv.fr",
    routers: [...routersOf("docker-compose.staging.yml"), { name: "production's redirect", rule: PRODUCTION_REDIRECT_OF_STAGING, priority: PRODUCTION_REDIRECT_OF_STAGING.length, rateLimits: "" }],
  },
]

type Request = { readonly host: string; readonly path: string; readonly userAgent: string }

const MATCHERS: Readonly<Record<string, (request: Request, first: string, second: string) => boolean>> = {
  Host: ({ host }, name) => host === name,
  PathPrefix: ({ path }, prefix) => path.startsWith(prefix),
  HeaderRegexp: ({ userAgent }, header, pattern) => (header === "User-Agent" ? new RegExp(pattern).test(userAgent) : assert.fail(`a header this test does not send: ${header}`)),
}

const matches = (routerRule: string, request: Request) =>
  routerRule.split(" && ").every(term => {
    const [, not, name = "", values = ""] = /^(!?)(\w+)\((.*)\)$/.exec(term) ?? assert.fail(`a rule term this test cannot read: ${term}`)
    const [first = "", second = ""] = Array.from(values.matchAll(/`([^`]*)`/g), ([, value = ""]) => value)
    const matcher = MATCHERS[name] ?? assert.fail(`a matcher this test does not know: ${name}`)
    return matcher(request, first, second) !== (not === "!")
  })

// As Traefik v3 chooses: the highest priority among the routers whose rule matches.
function routerFor(routers: readonly Router[], request: Request): Router {
  const [chosen, next] = routers.filter(router => matches(router.rule, request)).toSorted((a, b) => b.priority - a.priority)
  if (chosen === undefined) return assert.fail(`no router for ${JSON.stringify(request)}`)
  if (next !== undefined) assert.notEqual(chosen.priority, next.priority, `${chosen.name} or ${next.name}: Traefik's choice is left to chance`)
  return chosen
}

for (const { host, routers } of SITES) {
  test(`Traefik tells the link preview robots on ${host} by the service's very pattern, on every host whose pages it limits`, () => {
    const limitedHosts = routers.filter(router => /^Host\(`[^`]*`\)$/.test(router.rule) && router.rateLimits !== "").map(router => router.rule)
    const crawlers = routers.flatMap(router => {
      const [, ruleHost, pattern] = /^(Host\(`[^`]*`\)) && HeaderRegexp\(`User-Agent`, `([^`]*)`\)/.exec(router.rule) ?? []
      return ruleHost === undefined ? [] : [{ host: ruleHost, pattern }]
    })
    assert.deepEqual(new Set(crawlers.map(crawler => crawler.host)), new Set(limitedHosts))
    assert.equal(crawlers.length, limitedHosts.length)
    for (const { pattern } of crawlers) assert.equal(pattern, LINK_PREVIEW_AGENT_PATTERN)
  })

  test(`Traefik rate-limits every request to ${host} whatever its User-Agent: pages, images and data each by their own limit, a link preview robot's pages and images by another, its data as a browser's`, () => {
    const browser = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"
    const robot = "Twitterbot/1.0"
    const [page, image, data] = ["/", "/og/0123456789abcdef0123456789abcdef01234567/c0da0f04899d/e3b0c442.jpg", "/data/v2/current.json"] as const
    const limit = (path: string, userAgent: string) => routerFor(routers, { host, path, userAgent }).rateLimits
    const limits = { page: limit(page, browser), image: limit(image, browser), data: limit(data, browser), robots: limit(page, robot) }
    for (const [requests, middlewares] of Object.entries(limits)) assert.notEqual(middlewares, "", requests)
    assert.equal(new Set(Object.values(limits)).size, 4, JSON.stringify(limits))
    assert.equal(limit(image, robot), limits.robots)
    assert.equal(limit(data, robot), limits.data)
  })
}
