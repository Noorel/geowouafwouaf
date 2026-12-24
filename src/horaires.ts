import { versJour } from './affichage'
import type { Instant, Regle, Resultat } from './regles'

export interface Tranche {
  de: string
  /** Fin exclue, « 24:00 » en fin de journée. */
  a: string
  resultat: Resultat
}

export interface Saison {
  du: string
  au: string
  /** Vrai si l'horaire vaut toute l'année. */
  annuelle: boolean
  tranches: Tranche[]
}

type StatutA = (t: Instant) => Resultat

/** Heures où un changement est possible, bornes exactes des règles comprises. */
export function bornes(regles: Regle[]): string[] {
  const h = regles.flatMap((r) => [r.de, r.a]).filter((x): x is string => !!x && x !== '24:00')
  return [...new Set(['00:00', ...h])].sort()
}

/** Journée découpée en tranches de même statut. */
export function tranches(statutA: StatutA, heures: string[], jour: string): Tranche[] {
  const sortie: Tranche[] = []
  heures.forEach((de, i) => {
    const a = heures[i + 1] ?? '24:00'
    const resultat = statutA({ jour, heure: de })
    const avant = sortie.at(-1)
    if (avant?.resultat === resultat) avant.a = a
    else sortie.push({ de, a, resultat })
  })
  return sortie
}

/** Année découpée en saisons de même horaire journalier. */
export function saisons(statutA: StatutA, heures: string[]): Saison[] {
  const sortie: (Saison & { cle: string })[] = []
  for (let i = 0; i < 366; i++) {
    const jour = versJour(i)
    const t = tranches(statutA, heures, jour)
    const cle = JSON.stringify(t)
    const avant = sortie.at(-1)
    if (avant?.cle === cle) avant.au = jour
    else sortie.push({ du: jour, au: jour, annuelle: false, tranches: t, cle })
  }
  // Le 31 décembre et le 1er janvier se suivent : une même saison d'hiver ne compte qu'une fois.
  if (sortie.length > 1 && sortie[0]!.cle === sortie.at(-1)!.cle) sortie[0]!.du = sortie.pop()!.du
  if (sortie.length === 1) sortie[0]!.annuelle = true
  return sortie.map(({ du, au, annuelle, tranches }) => ({ du, au, annuelle, tranches }))
}

/** Créneaux regroupés par statut ; celui qui enjambe minuit est recollé (« de 19 h à 10 h »). */
export function creneaux(ts: Tranche[]): { resultat: Resultat; plages: [string, string][] }[] {
  const liste = ts.map((t) => ({ ...t }))
  if (liste.length > 1 && liste[0]!.resultat === liste.at(-1)!.resultat)
    liste[0]!.de = liste.pop()!.de
  return [...Map.groupBy(liste, (t) => t.resultat)].map(([resultat, l]) => ({
    resultat,
    plages: l.map((t): [string, string] => [t.de, t.a]),
  }))
}
