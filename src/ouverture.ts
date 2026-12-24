import { versHeure, versJour, versRang } from './affichage'
import type { Instant, Resultat } from './regles'

export type Periode = 'annee' | 'ete'

/** Part du temps passée dans chaque statut, de 8 h à 20 h, sur l'année ou du 15 juin au 15 septembre. */
export interface Bilan {
  parts: [Resultat, number][]
  /** Part ouverte aux chiens, en laisse ou non, silences des textes compris. */
  ouvert: number
  /** Part où seule une portion de la plage est ouverte. */
  partiel: number
}

const ORDRE: Resultat[] = ['autorise', 'implicite', 'laisse', 'variable', 'interdit', 'inconnu']
const HEURES = Array.from({ length: 12 }, (_, i) => versHeure((8 + i) * 60 + 30))

export function bilan(statutA: (t: Instant) => Resultat, periode: Periode): Bilan {
  const [du, au] = periode === 'ete' ? [versRang('06-15'), versRang('09-15')] : [0, 365]
  const n = new Map<Resultat, number>()
  for (let j = du; j <= au; j++)
    for (const heure of HEURES) {
      const r = statutA({ jour: versJour(j), heure })
      n.set(r, (n.get(r) ?? 0) + 1)
    }
  const part = (r: Resultat) => (n.get(r) ?? 0) / ((au - du + 1) * HEURES.length)
  return {
    parts: ORDRE.filter((r) => n.has(r)).map((r) => [r, part(r)]),
    ouvert: part('autorise') + part('implicite') + part('laisse'),
    partiel: part('variable'),
  }
}

/** La plus ouverte d'abord ; à égalité, celle qui l'est en partie, puis celle où un texte dispense de laisse. */
export function comparer(a: Bilan, b: Bilan): number {
  const libre = (x: Bilan) => x.parts.find(([r]) => r === 'autorise')?.[1] ?? 0
  return b.ouvert - a.ouvert || b.partiel - a.partiel || libre(b) - libre(a)
}

/** Arrondi qui ne transforme jamais une fermeture d'un jour en « 100 % ». */
export const pourcent = (x: number) =>
  `${x > 0.99 && x < 0.9999 ? 99 : x > 0 && x < 0.01 ? 1 : Math.round(x * 100)} %`
