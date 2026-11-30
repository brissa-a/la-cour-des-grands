import type { ReactNode } from "react"
import type { IsoDate } from "./data/isoDate.ts"
import { sourceLine } from "./footer.ts"

export function Footer({ generated, settings }: { generated: IsoDate | null; settings: ReactNode }) {
  return (
    <footer className="site-footer">
      <p>{sourceLine(generated)}</p>
      <details>
        <summary>Mentions légales et sources</summary>
        <p>Ce site est hébergé par Scaleway SAS, 8 rue de la Ville l'Évêque, 75008 Paris, France.</p>
        <p>Données : open data de l'Assemblée nationale. Photos : Assemblée nationale, détourées avec RMBG-2.0 de BRIA AI.</p>
        <p>
          Recherche par adresse : géocodage par le service de l'IGN (Géoplateforme), circonscriptions d'après les contours et la liste électorale publiés
          par l'INSEE (2022).
        </p>
        <p>Carte : INSEE, contours des circonscriptions législatives (3 mai 2022).</p>
      </details>
      <p className="footer-links">
        <a href="https://github.com/brissa-a/la-cour-des-grands" target="_blank" rel="noreferrer">
          GitHub ↗
        </a>
        <a href="https://www.paypal.com/donate?hosted_button_id=63W6MWNC6JTU6" target="_blank" rel="noreferrer">
          Faire un don ↗
        </a>
        {settings}
      </p>
    </footer>
  )
}
