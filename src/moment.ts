/** Moment de la visite. L'année ne sert qu'au calendrier : les règles reviennent chaque année. */
export interface Moment {
  /** AAAA-MM-JJ */
  date: string
  /** Minutes depuis minuit, par demi-heure. */
  minutes: number
}

const deux = (n: number) => String(n).padStart(2, '0')

export function maintenant(d = new Date()): Moment {
  return {
    date: `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`,
    minutes: d.getHours() * 60 + (d.getMinutes() < 30 ? 0 : 30),
  }
}

/** Le 15 juillet qui vient, à 14 h. */
export function pleinEte(aujourdhui: string): Moment {
  const annee = Number(aujourdhui.slice(0, 4)) + Number(aujourdhui.slice(5) > '07-15')
  return { date: `${annee}-07-15`, minutes: 14 * 60 }
}

export function decaler(date: string, jours: number): string {
  return new Date(Date.parse(`${date}T00:00Z`) + jours * 86_400_000).toISOString().slice(0, 10)
}

/** Même année, autre jour (MM-JJ). Le 29 février d'une année ordinaire devient le 1er mars. */
export function avecJour(date: string, mmjj: string): string {
  const [m, j] = mmjj.split('-').map(Number)
  return new Date(Date.UTC(Number(date.slice(0, 4)), m! - 1, j)).toISOString().slice(0, 10)
}

/** Date réelle, écrite en entier : écarte aussi « 0002-07-15 », produit pendant la frappe de l'année. */
export function dateValide(v: unknown): v is string {
  if (typeof v !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(v)) return false
  const t = Date.parse(`${v}T00:00Z`)
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(v)
}

export function momentValide(v: unknown): v is Moment {
  const { date, minutes } = (v ?? {}) as Partial<Moment>
  return dateValide(date) && Number.isInteger(minutes) && minutes! >= 0 && minutes! < 1440 && minutes! % 30 === 0 // prettier-ignore
}

/** « mercredi 15 juillet », ou « mer. 15 juil. » là où la place manque. */
export const enToutesLettres = (date: string, taille: 'long' | 'short' = 'long') =>
  new Date(`${date}T12:00Z`).toLocaleDateString('fr-FR', {
    weekday: taille,
    day: 'numeric',
    month: taille,
    timeZone: 'UTC',
  })
