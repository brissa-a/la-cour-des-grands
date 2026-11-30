import type { ConstituencyCode } from "../address/codes.ts"
import type { Atlas } from "../data/constituencyMap.ts"
import type { CategoryFeature, NumberFeature } from "../data/features.ts"
import type { DeputyId } from "../data/deputyId.ts"
import type { ViewBox } from "../data/viewBox.ts"

export const MISSING = ""

export const NOT_GIVEN = "Non renseigné"

export type Point = { readonly x: number; readonly y: number }

export type Line = { readonly label: string; readonly caption: string | null; readonly missing: boolean }

export type Part = {
  readonly key: string
  readonly label: string
  readonly title: string
  readonly caption: string | null
  readonly members: readonly DeputyId[]
}

export type ColoredPart = Part & { readonly color: string }

export type Parts<P extends Part = Part> = {
  readonly title: string
  readonly parts: readonly P[]
  readonly keyOf: (id: DeputyId) => string
}

export type Categories = Parts<ColoredPart> & { readonly colorOf: (id: DeputyId) => string }

export type Turnout = { readonly present: readonly Part[]; readonly absent: Part | null }

export type Numbers = {
  readonly feature: NumberFeature
  readonly unit: string
  readonly drawn: readonly DeputyId[]
  readonly valueOf: (id: DeputyId) => number | null
}

export type Room = string & { readonly __brand: "Room" }

export type Seat = Point & { readonly number: string }

export type Seats = {
  readonly seatOf: ReadonlyMap<DeputyId, Seat>
  readonly empty: readonly Seat[]
  readonly room: Room
  readonly box: ViewBox
}

export type Places = { readonly codeOf: ReadonlyMap<DeputyId, ConstituencyCode>; readonly held: ReadonlySet<ConstituencyCode>; readonly atlas: Atlas }

export type Data = {
  readonly nominal: Categories
  readonly ordinal: Parts
  readonly turnout: Turnout
  readonly numbers: Numbers
  readonly seats: Seats
  readonly places: Places
}

export type Shape = keyof Data

export type VoteSource = { readonly kind: "vote" }

export type SeatSource = { readonly kind: "seat" }

export type PlaceSource = { readonly kind: "place" }

export type Source = CategoryFeature | NumberFeature | VoteSource | SeatSource | PlaceSource

export type Positional = SeatSource | PlaceSource

export type SourceKind = Source["kind"]

export const OFFERS = {
  category: ["nominal"],
  number: ["ordinal", "numbers"],
  vote: ["nominal", "turnout"],
  seat: ["seats"],
  place: ["places"],
} as const satisfies Readonly<Record<SourceKind, readonly Shape[]>>

export type KindsFor<S extends Shape> = { [K in SourceKind]: [(typeof OFFERS)[K][number] & S] extends [never] ? never : K }[SourceKind]

export type SourceOf<K extends SourceKind> = Extract<Source, { readonly kind: K }>

export type SourceFor<S extends Shape> = SourceOf<KindsFor<S>>

export type Offered<K extends SourceKind> = { readonly [S in (typeof OFFERS)[K][number]]: Data[S] }

export type Reading<K extends SourceKind = SourceKind> = K extends SourceKind
  ? { readonly source: SourceOf<K>; readonly data: Offered<K>; readonly lineOf: (id: DeputyId) => Line | null }
  : never

export const VOTE: VoteSource = { kind: "vote" }

export const SEAT: SeatSource = { kind: "seat" }

export const PLACE: PlaceSource = { kind: "place" }

export function sourceKey(source: Source): string {
  switch (source.kind) {
    case "category":
    case "number":
      return source.key
    case "vote":
    case "seat":
    case "place":
      return source.kind
  }
}
