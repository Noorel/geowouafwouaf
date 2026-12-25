import { heure, versHeure, versJour, versRang } from './affichage.ts'
import {
  reglesDePlage,
  statutA,
  type Commune,
  type Departement,
  type Regle,
  type Zone,
} from './regles.ts'

/** Heures où le chien est admis chaque jour de juillet et août, de 7 h à 22 h. */
export interface Creneau {
  /** Début de l'ouverture qui court jusqu'à 22 h ; « 07:00 » : toute la journée. */
  des: string
  /** Fin de l'ouverture du matin, s'il y en a une. */
  matin?: string
}

const JOURS = Array.from({ length: 62 }, (_, i) => versJour(versRang('07-01') + i))
const HEURES = Array.from({ length: 30 }, (_, i) => versHeure(7 * 60 + i * 30))

/**
 * Null si la soirée n'ouvre pas tous les jours, au plus tard à 20 h. Condition ou silence d'un texte
 * valent refus. Avec plusieurs jeux de règles, heures où tous admettent le chien.
 */
export function creneauEte(...jeux: Regle[][]): Creneau | null {
  const ferme = HEURES.map((h) =>
    jeux.some((regles) =>
      JOURS.some((jour) => !['laisse', 'autorise'].includes(statutA(regles, { jour, heure: h }))),
    ),
  )
  const des = HEURES[ferme.lastIndexOf(true) + 1]
  if (!des || des > '20:00') return null
  const premier = ferme.indexOf(true)
  return premier > 0 ? { des, matin: HEURES[premier] } : { des }
}

/** Partie d'une plage ouverte les soirs d'été : une zone située, ou le reste de la plage. */
export interface Partie {
  zone?: Zone
  creneau: Creneau
  /** Vrai si une zone située de la même plage reste fermée le soir. */
  sauf?: boolean
}

/** Zones qui ne couvrent qu'une portion de la plage. */
export const zonesPartielles = (commune: Commune | undefined, id: string) =>
  (commune?.zones ?? []).filter((z) => z.partielle && z.plages.includes(id))

/**
 * Parties ouvertes les soirs d'été dont on sait où elles sont.
 * Aucune si une zone que rien ne situe suit une autre règle le soir : on ne saurait pas d'où partir.
 * Si elle ouvre aussi le soir, le reste de la plage prend les heures les plus strictes des deux.
 */
export function partiesEte(commune: Commune | undefined, id: string, dep?: Departement): Partie[] {
  const generales = reglesDePlage(commune, id, dep)
  const reste = creneauEte(generales)
  const zones = zonesPartielles(commune, id).map((zone) => ({ zone, creneau: creneauEte(zone.regles) })) // prettier-ignore
  if (zones.some((z) => !z.zone.entre && !z.creneau !== !reste)) return []
  const flous = zones.filter((z) => !z.zone.entre).map((z) => z.zone.regles)
  const strict = reste && creneauEte(generales, ...flous)
  if (reste && !strict) return []
  return [
    ...(strict ? [{ creneau: strict, sauf: zones.some((z) => !z.creneau) }] : []),
    ...zones.flatMap(({ zone, creneau }) => (zone.entre && creneau ? [{ zone, creneau }] : [])),
  ]
}

/** « Avant 10 h et après 19 h, sauf une zone interdite ». */
export function direPartie({ creneau: { des, matin }, sauf }: Partie): string {
  const soir = `près ${heure(des)}`
  const heures = matin ? `Avant ${heure(matin)} et a${soir}` : `A${soir}`
  return (
    (des === HEURES[0] ? 'Toute la journée' : heures) + (sauf ? ', sauf une zone interdite' : '')
  )
}

export interface Commerce {
  nom?: string
  /** Identifiant OpenStreetMap, « node/123 ». */
  osm: string
  /** Mètres à pied depuis la partie ouverte de la plage. */
  m: number
}
/** Une ligne de public/data/top.json, écrit par scripts/top.ts. */
export interface Classee {
  id: string
  /** Nom de la zone d'où part le trajet ; absent pour le reste de la plage. */
  zone?: string
  /** Commerces à moins d'un kilomètre à pied ; au moins un des deux. */
  boulangerie?: Commerce
  glacier?: Commerce
  /** Avertissement, si deux textes officiels se contredisent. */
  doute?: string
}

/** « Boulangerie à 140 m, glacier à 90 m ». */
export function direCommerces({ boulangerie, glacier }: Classee): string {
  const dits = [
    boulangerie && `boulangerie à ${boulangerie.m} m`,
    glacier && `glacier à ${glacier.m} m`,
  ]
  const texte = dits.filter(Boolean).join(', ')
  return texte[0]!.toUpperCase() + texte.slice(1)
}

/** Partie d'où part le trajet, avec ses heures d'aujourd'hui ; absente si la règle a changé. */
export const partieClassee = (c: Classee, commune: Commune | undefined, dep?: Departement) =>
  partiesEte(commune, c.id, dep).find((p) => p.zone?.nom === c.zone)
