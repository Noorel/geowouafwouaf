/** Modèle du référentiel et calcul du statut d'une plage à un instant donné. */

export type Statut = 'interdit' | 'laisse' | 'autorise'

export interface Regle {
  statut: Statut
  /** Période récurrente « MM-JJ », bornes incluses. Absente = toute l'année. Peut enjamber le nouvel an. */
  du?: string
  au?: string
  /** Créneau « HH:MM », heure locale, fin exclue. Absent = toute la journée. Peut enjamber minuit. */
  de?: string
  a?: string
  /** Condition que le calcul ne sait pas évaluer (marée basse, bande de sable, taille du chien…). */
  condition?: string
  /** Vrai si le texte ne dit rien de ce cas : ni interdit, ni expressément autorisé. */
  implicite?: boolean
  /** `url` de la source qui fonde cette règle. Facultatif si la fiche n'a qu'une source. */
  source?: string
}

export type TypeSource = 'arrete' | 'mairie' | 'prefecture' | 'office-tourisme' | 'autre'

export interface Source {
  type: TypeSource
  url: string
  titre: string
  /** Date du texte ou de la page (AAAA, AAAA-MM ou AAAA-MM-JJ) si elle est connue. */
  date?: string
  /** Passage ou résumé court qui fonde les règles. */
  extrait?: string
}

export interface Zone {
  /** Libellé exact du texte : plage, portion ou accès. */
  nom: string
  /** Identifiants des plages de la carte concernées. Vide si la correspondance n'est pas certaine. */
  plages: string[]
  /** Vrai si la zone ne couvre qu'une partie de ces plages : elle n'en fixe alors pas la couleur. */
  partielle?: boolean
  regles: Regle[]
  note?: string
  /** Repères [longitude, latitude] des deux bouts d'une portion, le long de la côte. */
  entre?: [[number, number], [number, number]]
  /** D'où viennent ces repères : « poste de secours (OpenStreetMap), 150 m de chaque côté ». */
  repere?: string
  /** `nom` des accès de la commune que cite la règle : ils ressortent sur la carte. */
  acces?: string[]
}

/** Accès de plage ou poste de secours numéroté. Chaque commune a sa propre numérotation. */
export interface Acces {
  /** Tel qu'affiché sur place : « 66 », « LONGE 14 », « Poste 1 ». */
  nom: string
  /** [longitude, latitude] du débouché sur la plage. */
  point: [number, number]
}

/** « Accès 66 », mais « Poste 1 » reste tel quel. */
export const nomAcces = (nom: string) => (/^\d/.test(nom) ? `Accès ${nom}` : nom)

export interface Commune {
  insee: string
  nom: string
  /** verifie = arrêté, mairie ou préfecture ; indicatif = source secondaire ; introuvable = cherché sans succès. */
  fiabilite: 'verifie' | 'indicatif' | 'introuvable'
  verifieLe: string
  /** Date de la seconde lecture, faite sans connaître la première, qui a confirmé la fiche. */
  reluLe?: string
  /** Règles qui valent pour toutes les plages de la commune sans zone dédiée. */
  regles: Regle[]
  zones: Zone[]
  sources: Source[]
  note?: string
  /** Plans des plages publiés par la ville ou l'office de tourisme. */
  plans?: { titre: string; url: string }[]
  acces?: Acces[]
  /** D'où viennent les positions des accès : plan de la ville, OpenStreetMap… */
  accesDe?: { titre: string; url: string }[]
}

/** Règle préfectorale ou règlement sanitaire départemental : vaut là où la commune ne dit rien. */
export interface Departement {
  dep: string
  verifieLe: string
  regles: Regle[]
  sources: Source[]
  note?: string
}

/** Fichier compilé par scripts/referentiel.ts. */
export interface Referentiel {
  communes: Record<string, Commune>
  departements: Record<string, Departement>
}

/** Sources citées par ces règles ; toutes celles de la fiche si le lien n'est pas encore précisé. */
export function sourcesDe(regles: Regle[], sources: Source[]): Source[] {
  const urls = new Set(regles.map((r) => r.source).filter(Boolean))
  return urls.size ? sources.filter((s) => urls.has(s.url)) : sources
}

/** Heure locale de la plage, telle que saisie par l'utilisateur. */
export interface Instant {
  jour: string // MM-JJ
  heure: string // HH:MM
}

export type Resultat = Statut | 'implicite' | 'variable' | 'inconnu'

function dansPeriode(r: Regle, jour: string): boolean {
  if (!r.du || !r.au) return true
  return r.du <= r.au ? jour >= r.du && jour <= r.au : jour >= r.du || jour <= r.au
}

function dansCreneau(r: Regle, heure: string): boolean {
  if (!r.de && !r.a) return true
  const de = r.de ?? '00:00'
  const a = r.a ?? '24:00'
  return de <= a ? heure >= de && heure < a : heure >= de || heure < a
}

/**
 * Statut à l'instant donné. La première règle applicable l'emporte : le référentiel les range
 * de la plus précise à la plus générale. Sans règle applicable, on ne devine pas : « inconnu ».
 */
export function statutA(regles: Regle[], t: Instant): Resultat {
  const r = regleA(regles, t)
  if (!r) return 'inconnu'
  if (r.condition) return 'variable'
  return r.implicite ? 'implicite' : r.statut
}

const regleA = (regles: Regle[], t: Instant) =>
  regles.find((r) => dansPeriode(r, t.jour) && dansCreneau(r, t.heure))

/** Règles d'une plage : sa zone, sinon la commune ; le département ne comble que les silences. */
export function reglesDePlage(
  commune: Commune | undefined,
  plageId: string,
  dep?: Departement,
): Regle[] {
  const zone = commune?.zones.find((z) => !z.partielle && z.plages.includes(plageId))
  return [...(zone?.regles ?? commune?.regles ?? []), ...(dep?.regles ?? [])]
}

/** Statut d'une plage. « variable » si une portion suit d'autres règles que le reste. */
export function statutPlage(
  commune: Commune | undefined,
  plageId: string,
  t: Instant,
  dep?: Departement,
): Resultat {
  const base = statutA(reglesDePlage(commune, plageId, dep), t)
  const portions = commune?.zones.filter((z) => z.partielle && z.plages.includes(plageId)) ?? []
  return portions.some((z) => statutA(z.regles, t) !== base) ? 'variable' : base
}

export interface Endroit {
  /** Portion concernée ; absent pour le reste de la plage, ou la plage entière. */
  zone?: Zone
  resultat: Resultat
  condition?: string
}

/** Ce que cache « variable » : chaque portion dont la règle diffère, puis le reste de la plage. */
export function endroits(
  commune: Commune | undefined,
  plageId: string,
  t: Instant,
  dep?: Departement,
): Endroit[] {
  const lire = (regles: Regle[], zone?: Zone): Endroit => {
    const r = regleA(regles, t)
    const resultat = !r ? 'inconnu' : r.implicite ? 'implicite' : r.statut
    return { zone, resultat, condition: r?.condition }
  }
  const reste = lire(reglesDePlage(commune, plageId, dep))
  const portions = (commune?.zones ?? [])
    .filter((z) => z.partielle && z.plages.includes(plageId))
    .map((z) => lire(z.regles, z))
    .filter((e) => e.resultat !== reste.resultat || e.condition !== reste.condition)
  return [...portions, reste]
}

/** Statut d'ensemble d'une commune : celui de ses plages s'il est unique, sinon « variable ». */
export function statutCommun(statuts: Resultat[]): Resultat {
  const [premier = 'inconnu', ...autres] = new Set(statuts)
  return autres.length ? 'variable' : premier
}
