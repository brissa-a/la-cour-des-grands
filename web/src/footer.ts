import type { IsoDate } from "./data/isoDate.ts"
import { longDate } from "./profile/format.ts"

export function sourceLine(generated: IsoDate | null): string {
  return generated === null ? "Données de l'Assemblée nationale." : `Données de l'Assemblée nationale, à jour le ${longDate(generated)}.`
}
