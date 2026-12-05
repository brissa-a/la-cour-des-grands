import type { Segment } from "./jsonKeys.ts"
import { decimal, defaults, integer, isLeaf, nodeAt, parseConfig, toggle, type ConfigOf, type Schema } from "./schema.ts"

const SCHEMA = {
  preview: {
    openSpeedPxPerS: integer(
      0,
      2000,
      100,
      "Vitesse du pointeur, en pixels par seconde, sous laquelle la carte s'ouvre. Une fois ouverte, elle suit les sièges jusqu'au double de cette vitesse.",
    ),
    speedWindowMs: integer(
      0,
      2000,
      100,
      "Durée, en millisecondes, sur laquelle la vitesse du pointeur est mesurée. Plus elle est longue, plus la carte attend après un mouvement rapide.",
    ),
    holdMs: integer(
      0,
      2000,
      200,
      "Temps pendant lequel la carte reste affichée après avoir quitté un siège, en millisecondes. Revenir sur un siège pendant ce temps la garde ouverte.",
    ),
  },
  zoom: {
    scrollRate: decimal(
      0,
      0.02,
      0.002,
      "Zoom produit par le défilement vertical à deux doigts sur le trackpad, ou par une molette sans crans, par pixel défilé. L'inertie après avoir levé les doigts suit le même taux, le zoom ralentit donc avec elle.",
    ),
    pinchRate: decimal(
      0,
      0.1,
      0.01,
      "Zoom produit par un pincement sur le trackpad dans Chrome, Firefox et Edge, par pixel envoyé par le navigateur. À 0.01, le point sous les doigts reste en place dans Chrome. Safari suit les doigts sans ce réglage.",
    ),
    wheelStepPercent: integer(
      1,
      100,
      10,
      "Zoom produit par un cran de molette de souris, en pour cent. Un coup de molette rapide sur une souris accélérée peut compter pour plusieurs crans.",
    ),
    wheelAnimationMs: integer(
      0,
      1000,
      200,
      "Durée, en millisecondes, du mouvement qui amène le zoom à sa cible après un cran de molette. Un nouveau cran prolonge le mouvement sans le freiner. À 0, le zoom saute directement à sa cible.",
    ),
    tapWaitMs: integer(
      0,
      1000,
      300,
      "Attente, en millisecondes, entre le lever du doigt et l'effet d'une touche sur la figure (carte, fiche ou fermeture), le temps de voir si une seconde touche suit : deux touches rapides zooment, deux doigts posés et levés dans ce délai dézooment. 300 comme Google Maps. À 0, la touche agit aussitôt et ces deux gestes ne marchent plus. La souris n'attend jamais.",
    ),
    oneFingerPxPerDoubling: integer(
      10,
      1000,
      128,
      "Glissé vertical, en pixels, qui double le zoom quand le doigt reste posé à la seconde de deux touches rapides : vers le bas il zoome, vers le haut il dézoome. 128 comme Google Maps.",
    ),
    inertia: toggle(
      true,
      "Élan de la figure quand on la lâche en mouvement, au doigt ou à la souris, comme sur Google Maps : elle continue sur sa lancée et ralentit jusqu'à s'arrêter. Un pincement lâché en mouvement prolonge un peu le zoom. Lâchée lentement ou après un arrêt du doigt, la figure s'arrête net. Le moindre appui, la molette ou un bouton de zoom l'arrête aussitôt. Jamais d'élan quand le système demande de réduire les animations. Le trackpad garde son propre élan, que ce réglage ne touche pas.",
    ),
    inertiaHalfLifeMs: integer(
      10,
      1000,
      80,
      "Freinage de l'élan après un glissé : la vitesse est divisée par deux toutes les tant de millisecondes. Plus c'est long, plus la figure va loin. À 80, un lancer ordinaire s'arrête en une demi-seconde environ.",
    ),
    pinchInertiaHalfLifeMs: integer(
      10,
      1000,
      40,
      "Freinage du zoom qui se prolonge après un pincement : sa vitesse est divisée par deux toutes les tant de millisecondes. Plus court que pour un glissé, l'élan du zoom reste petit.",
    ),
  },
  address: {
    boundaryMeters: integer(
      0,
      1000,
      300,
      "Distance, en mètres, sous laquelle une adresse proche d'une autre circonscription est vérifiée dans la liste électorale de l'INSEE. Au-delà, les contours suffisent. Une voie ou un lieu-dit sans numéro est toujours vérifié, de même que toute adresse d'une commune sans contours publiés. À 0, la liste n'est consultée que dans ces cas et pour les adresses hors de tout contour.",
    ),
  },
} satisfies Schema

export type Config = ConfigOf<typeof SCHEMA>

export type KeyHelp = { kind: "option"; description: string; expected: string; fallback: unknown } | { kind: "group" } | { kind: "unknown" }

export function keyHelp(path: readonly Segment[]): KeyHelp {
  if (!path.every(segment => typeof segment === "string")) return { kind: "unknown" }
  const node = nodeAt(SCHEMA, path)
  if (node === undefined) return { kind: "unknown" }
  if (!isLeaf(node)) return { kind: "group" }
  return { kind: "option", description: node.description, expected: node.expected, fallback: node.fallback }
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">

const STORAGE_KEY = "lcdg:config"

export type Saved = { ok: true; config: Config; persisted: boolean } | { ok: false; errors: string[] }

export type ConfigStore = {
  get: () => Config
  text: () => string
  save: (text: string) => Saved
  reset: () => { persisted: boolean }
  subscribe: (listener: () => void) => () => void
}

export function createConfigStore(storage: Storage | null): ConfigStore {
  const fallback = defaults(SCHEMA)
  let config = load(storage, fallback)
  const listeners = new Set<() => void>()

  const apply = (next: Config) => {
    if (next === config) return
    config = next
    for (const listener of listeners) listener()
  }

  return {
    get: () => config,
    text: () => JSON.stringify(config, null, 2),
    save(text) {
      const parsed = parseConfig(SCHEMA, text, config)
      if (!parsed.ok) return parsed
      const persisted = write(storage, JSON.stringify(parsed.config))
      apply(parsed.config)
      return { ...parsed, persisted }
    },
    reset() {
      const persisted = write(storage, null)
      const parsed = parseConfig(SCHEMA, "{}", config)
      if (parsed.ok) apply(parsed.config)
      return { persisted }
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

function load(storage: Storage | null, fallback: Config): Config {
  const saved = read(storage)
  if (saved === null) return fallback
  const parsed = parseConfig(SCHEMA, saved, fallback)
  if (parsed.ok) return parsed.config
  console.warn(`${STORAGE_KEY} ignored: ${parsed.errors.join("; ")}`)
  return fallback
}

function read(storage: Storage | null): string | null {
  try {
    return storage?.getItem(STORAGE_KEY) ?? null
  } catch {
    return null
  }
}

function write(storage: Storage | null, value: string | null): boolean {
  if (storage === null) return value === null
  try {
    if (value === null) storage.removeItem(STORAGE_KEY)
    else storage.setItem(STORAGE_KEY, value)
    return true
  } catch (error) {
    console.warn(`${STORAGE_KEY} not saved`, error)
    return false
  }
}
