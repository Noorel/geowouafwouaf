import { STATUTS } from './affichage'
import type { Resultat } from './regles'
import { SOLS, type Sol } from './sol'

/** Cases cochées de la légende. Rien de coché dans un groupe : le groupe laisse tout passer. */
export type Filtre = (Resultat | Sol)[]

export const filtreValide = (v: unknown) =>
  Array.isArray(v) && v.every((k) => Object.hasOwn(STATUTS, k) || Object.hasOwn(SOLS, k))

/** Une des règles cochées, et un des sols cochés. */
export function passe(filtre: Filtre, statut: Resultat, sol?: Sol): boolean {
  const regles = filtre.filter((k) => k in STATUTS)
  const sols = filtre.filter((k) => k in SOLS)
  return (
    (!regles.length || regles.includes(statut)) && (!sols.length || (!!sol && sols.includes(sol)))
  )
}
