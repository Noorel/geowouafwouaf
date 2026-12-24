import type { Commune, Endroit, Resultat } from './regles'

/** L'indigo de « en laisse » se détache du bleu de l'eau sur les fonds IGN. */
export const STATUTS: Record<Resultat, { libelle: string; couleur: string }> = {
  autorise: { libelle: 'Autorisé', couleur: '#0b9e78' },
  implicite: { libelle: 'Pas d’interdiction connue', couleur: '#93cfae' },
  laisse: { libelle: 'Tenu en laisse', couleur: '#5a4fcf' },
  variable: { libelle: 'Partiel ou sous condition', couleur: '#f0a202' },
  interdit: { libelle: 'Interdit', couleur: '#d1382c' },
  inconnu: { libelle: 'Non vérifié', couleur: '#7c919b' },
}

/** « Tenu en laisse, sauf une zone », « Interdit sous condition ». */
export function resumer(lieux: Endroit[]): string {
  const { resultat, condition } = lieux.at(-1)!
  const n = lieux.length - 1
  const sauf = n > 1 ? `, sauf ${n} zones` : n ? ', sauf une zone' : ''
  return STATUTS[resultat].libelle + (condition ? ' sous condition' : '') + sauf
}

export const FIABILITE: Record<Commune['fiabilite'], string> = {
  verifie: 'Source officielle lue',
  indicatif: 'Source secondaire, à confirmer',
  introuvable: 'Aucun texte trouvé en ligne',
}

const MOIS =
  'janvier février mars avril mai juin juillet août septembre octobre novembre décembre'.split(' ')

export function jour(mmjj: string): string {
  const [m, j] = mmjj.split('-').map(Number)
  return `${j === 1 ? '1er' : j} ${MOIS[m! - 1]}`
}

export const heure = (h: string) => h.replace(/^0/, '').replace(':', ' h ').replace(/ 00$/, '')

const deux = (n: number) => String(n).padStart(2, '0')

/** Rang 0 à 365 dans une année bissextile, pour que le 29 février existe. */
export function versJour(rang: number): string {
  return new Date(Date.UTC(2024, 0, 1 + rang)).toISOString().slice(5, 10)
}

export function versRang(mmjj: string): number {
  return (Date.parse(`2024-${mmjj}T00:00Z`) - Date.UTC(2024, 0, 1)) / 86_400_000
}

export function versHeure(minutes: number): string {
  return `${deux(Math.floor(minutes / 60))}:${deux(minutes % 60)}`
}

const ABREGES = 'janv févr mars avr mai juin juil août sept oct nov déc'.split(' ')
/** Premier jour de chaque mois, en fraction de l'année. */
export const DEBUTS_MOIS = MOIS.map((nom, i) => ({
  nom,
  abrege: ABREGES[i]!,
  position: versRang(`${deux(i + 1)}-01`) / 366,
}))
