/**
 * Valide referentiel/*.json et le compile dans public/data/regles.json (carte) et regles.csv (contrôle).
 *   npm run referentiel                 valide, compile, affiche la couverture
 *   npm run referentiel -- a-faire 44   liste en JSON les communes littorales du 44 sans fiche
 */
import { readdirSync, readFileSync, writeFileSync, writeSync } from 'node:fs'
import { buffer, containsCoordinate, createEmpty, extend, getCenter } from 'ol/extent.js'
import GeoJSON from 'ol/format/GeoJSON.js'
import type Geometry from 'ol/geom/Geometry.js'
import { fromLonLat } from 'ol/proj.js'
import { getDistance } from 'ol/sphere.js'
import { partieClassee, type Classee } from '../src/ete.ts'
import { decouper } from '../src/portions.ts'
import type { Commune, Departement, Referentiel, Regle, Source } from '../src/regles.ts'

const lire = (f: string) => JSON.parse(readFileSync(f, 'utf8'))
const plages = new GeoJSON().readFeatures(lire('public/data/plages.json')).map((f) => {
  const [lon, lat] = getCenter(f.getGeometry()!.getExtent()).map((n) => Number(n!.toFixed(4)))
  return { id: f.get('id'), nom: f.get('nom'), insee: f.get('insee'), commune: f.get('commune'), dep: f.get('dep'), littoral: f.get('littoral'), lon, lat } // prettier-ignore
})
const parCommune = Map.groupBy(plages, (p) => p.insee as string)
const littorales = [...parCommune].filter(([, ps]) => ps.some((p) => p.littoral))
const fichiers = readdirSync('referentiel').filter((f) => f.endsWith('.json'))

if (process.argv[2] === 'a-faire') {
  const dep = process.argv[3]
  const faites = new Set(fichiers.map((f) => f.replace('.json', '')))
  const reste = littorales
    .filter(([insee, ps]) => ps[0]!.dep === dep && !faites.has(insee))
    .map(([insee, ps]) => ({
      insee,
      nom: ps[0]!.commune,
      plages: ps.map(({ id, nom, lat, lon }) => ({ id, nom, lat, lon })),
    }))
  // Écriture synchrone : console.log puis process.exit() tronque la sortie d'un tube à 64 Ko.
  const sortie = Buffer.from(JSON.stringify(reste, null, 1) + '\n')
  for (let i = 0; i < sortie.length;) i += writeSync(1, sortie, i)
  process.exit()
}

const erreurs: string[] = []
const JOUR = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/

function verifierRegles(ou: string, regles: Regle[]) {
  if (!Array.isArray(regles)) return void erreurs.push(`${ou} : regles absentes`)
  regles.forEach((r, i) => {
    const ko = (m: string) => erreurs.push(`${ou}, règle ${i + 1} : ${m}`)
    if (!['interdit', 'laisse', 'autorise'].includes(r.statut)) ko(`statut « ${r.statut} »`)
    if (!r.du !== !r.au) ko('du et au vont ensemble')
    for (const j of [r.du, r.au])
      if (j && (!JOUR.test(j) || new Date(`2024-${j}T00:00Z`).toISOString().slice(5, 10) !== j))
        ko(`jour « ${j} »`)
    for (const h of [r.de, r.a]) if (h && !HEURE.test(h)) ko(`heure « ${h} »`)
    if (!r.du && !r.de && !r.a && i < regles.length - 1) ko('masque les règles suivantes')
  })
}

function verifierSources(ou: string, sources: Source[], officielle: boolean) {
  if (!Array.isArray(sources)) return void erreurs.push(`${ou} : sources absentes`)
  for (const s of sources) {
    if (!['arrete', 'mairie', 'prefecture', 'office-tourisme', 'autre'].includes(s.type))
      erreurs.push(`${ou} : type de source « ${s.type} »`)
    if (!URL.canParse(s.url) || !/^https?:/.test(s.url)) erreurs.push(`${ou} : url « ${s.url} »`)
    if (s.date && !/^\d{4}(-\d\d(-\d\d)?)?$/.test(s.date))
      erreurs.push(`${ou} : date « ${s.date} »`)
  }
  if (
    officielle &&
    !sources.some((s) => ['arrete', 'mairie', 'prefecture'].includes(s.type) && s.extrait)
  )
    // prettier-ignore
    erreurs.push(`${ou} : aucune source officielle avec extrait`)
}

const emprises = new Map(
  new GeoJSON({ featureProjection: 'EPSG:3857' })
    .readFeatures(readFileSync('public/data/plages.json', 'utf8'))
    .map((f) => [f.get('id') as string, f.getGeometry() as Geometry]),
)
const ref: Referentiel = { communes: {}, departements: {} }
for (const f of fichiers) {
  let d: Commune & Departement
  try {
    d = lire(`referentiel/${f}`)
  } catch (e) {
    erreurs.push(`${f} : JSON illisible (${e})`)
    continue
  }
  if (!/^\d{4}-\d\d-\d\d$/.test(d.verifieLe)) erreurs.push(`${f} : verifieLe`)
  if (f.startsWith('dep-')) {
    if (f !== `dep-${d.dep}.json`) erreurs.push(`${f} : dep`)
    verifierRegles(f, d.regles)
    verifierSources(f, d.sources, d.regles?.length > 0)
    ref.departements[d.dep] = d
    continue
  }
  const ids = new Set(parCommune.get(d.insee)?.map((p) => p.id))
  if (f !== `${d.insee}.json` || !ids.size) erreurs.push(`${f} : insee « ${d.insee} »`)
  if (d.reluLe && !/^\d{4}-\d\d-\d\d$/.test(d.reluLe)) erreurs.push(`${f} : reluLe`)
  if (!['verifie', 'indicatif', 'introuvable'].includes(d.fiabilite))
    erreurs.push(`${f} : fiabilite`)
  verifierRegles(f, d.regles)
  verifierSources(f, d.sources, d.fiabilite === 'verifie')
  const accesConnus = new Map((d.acces ?? []).map((a) => [a.nom, a.point]))
  if (accesConnus.size !== (d.acces?.length ?? 0)) erreurs.push(`${f} : accès en double`)
  if (accesConnus.size && !d.accesDe?.length) erreurs.push(`${f} : accès sans « accesDe »`)
  for (const s of [...(d.accesDe ?? []), ...(d.plans ?? [])])
    if (!s.titre || !URL.canParse(s.url) || !/^https?:/.test(s.url))
      erreurs.push(`${f} : lien « ${s.url} »`)
  const emprise = createEmpty()
  for (const id of ids) extend(emprise, emprises.get(id)!.getExtent())
  // À 1 km environ au plus des plages de la commune : au-delà, le numéro vient d'une autre série.
  for (const [nom, point] of accesConnus)
    if (!containsCoordinate(buffer(emprise, 1500), fromLonLat(point)))
      erreurs.push(`${f} : accès « ${nom} » loin des plages`)
  const entieres = new Set<string>()
  for (const z of d.zones ?? []) {
    verifierRegles(`${f} « ${z.nom} »`, z.regles)
    for (const a of z.acces ?? [])
      if (!accesConnus.has(a)) erreurs.push(`${f} « ${z.nom} » : accès « ${a} » non situé`)
    if (z.entre) {
      const ko = (m: string) => erreurs.push(`${f} « ${z.nom} » : ${m}`)
      if (!z.partielle || !z.repere) ko('« entre » demande partielle et repere')
      const long = getDistance(...z.entre)
      if (!(long > 5 && long < 8000)) ko(`portion de ${Math.round(long)} m`)
      else if (z.plages.length && !z.plages.some((id) => decouper(emprises.get(id)!, z.entre!)))
        ko('repères hors de ses plages')
    }
    for (const id of z.plages) {
      if (!ids.has(id)) erreurs.push(`${f} « ${z.nom} » : plage ${id} hors commune`)
      if (!z.partielle && entieres.has(id))
        erreurs.push(`${f} : plage ${id} dans deux zones entières`)
      if (!z.partielle) entieres.add(id)
    }
  }
  const n = d.regles?.length + (d.zones?.length ?? NaN)
  if (!(d.fiabilite === 'introuvable' ? n === 0 : n > 0))
    erreurs.push(`${f} : règles incohérentes avec « ${d.fiabilite} »`)
  ref.communes[d.insee] = d
}

/** Rattache chaque règle à sa source : explicite, ou évidente quand la fiche n'en a qu'une. */
function rattacher(ou: string, regles: Regle[], sources: Source[], relue: boolean) {
  for (const r of regles) {
    if (sources.length === 1) r.source ??= sources[0]!.url
    if (r.source && !sources.some((s) => s.url === r.source))
      erreurs.push(`${ou} : source de règle absente de la fiche « ${r.source} »`)
    if (!r.source && relue) erreurs.push(`${ou} : fiche relue mais règle sans source`)
  }
}
for (const [k, c] of Object.entries(ref.communes))
  for (const x of [c, ...c.zones]) rattacher(`${k} « ${x.nom} »`, x.regles, c.sources, !!c.reluLe)
for (const [k, d] of Object.entries(ref.departements))
  rattacher(`dep-${k}`, d.regles, d.sources, false)

/** Ce que l'import ne sait pas : noms lus sur les plans des villes, plages sans chemin connu. */
interface Complement {
  nom?: string
  /** Document où le nom est écrit. */
  nomDe?: string
  sansChemin?: true
}
const complements: Record<string, Complement> = lire('complements/plages.json')
const carte = lire('public/data/plages.json')
for (const { properties: p } of carte.features) {
  const c = complements[p.id]
  delete p.sansChemin
  if (!c) continue
  if (!c.nom !== !c.nomDe || (c.nomDe && !URL.canParse(c.nomDe)))
    erreurs.push(`complements : ${p.id}, nom et nomDe vont ensemble`)
  Object.assign(p, c)
  if (c.nom) delete p.pres
}
for (const id of Object.keys(complements))
  if (!emprises.has(id)) erreurs.push(`complements : plage ${id} inconnue`)

// Une règle corrigée peut fermer une plage classée : le classement est alors à refaire.
const horsTop = (lire('public/data/top.json').plages as Classee[]).filter((c) => {
  const p = plages.find((p) => p.id === c.id)
  return !p || !partieClassee(c, ref.communes[p.insee], ref.departements[p.dep])
})

if (erreurs.length) {
  console.error(erreurs.join('\n'))
  process.exit(1)
}
writeFileSync('public/data/regles.json', JSON.stringify(ref))
writeFileSync('public/data/plages.json', JSON.stringify(carte))

// Une ligne par règle, à ouvrir dans un tableur pour contrôler chaque donnée à sa source.
const cellule = (v: unknown) => {
  const t = String(v ?? '').replace(/^[=+@-]/, "'$&")
  return /[";\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t
}
const lignes: unknown[][] = [
  ['Département', 'INSEE', 'Commune', 'Secteur', 'Portion', 'Statut', 'Texte muet', 'Du', 'Au', 'De', 'À', 'Condition', 'Fiabilité', 'Lu le', 'Relu le', 'Type de source', 'Date du texte', 'Titre', 'Extrait', 'Lien', 'Note'], // prettier-ignore
]
type Portee = Pick<Commune, 'sources' | 'verifieLe' | 'note'> & Partial<Commune>
function ajouter(dep: string, c: Portee, secteur: string, regles: Regle[], portion = false) {
  for (const r of regles.length ? regles : [undefined]) {
    const s = c.sources.find((s) => s.url === r?.source)
    lignes.push([dep, c.insee, c.nom, secteur, portion ? 'oui' : '', r?.statut, r?.implicite ? 'oui' : '', r?.du, r?.au, r?.de, r?.a, r?.condition, c.fiabilite, c.verifieLe, c.reluLe, s?.type, s?.date, s?.titre, s?.extrait, s?.url ?? c.sources.map((s) => s.url).join(' '), c.note]) // prettier-ignore
  }
}
for (const d of Object.values(ref.departements)) ajouter(d.dep, d, 'Tout le département', d.regles)
for (const c of Object.values(ref.communes)) {
  const dep = parCommune.get(c.insee)![0]!.dep
  if (c.regles.length || !c.zones.length) ajouter(dep, c, 'Toute la commune', c.regles)
  for (const z of c.zones) ajouter(dep, c, z.nom, z.regles, z.partielle)
}
// Marque d'ordre des octets : Excel lit alors correctement les accents.
writeFileSync('public/data/regles.csv', '\ufeff' + lignes.map((l) => l.map(cellule).join(';')).join('\r\n')) // prettier-ignore

const compte = (l: string) => Object.values(ref.communes).filter((c) => c.fiabilite === l).length
console.log(
  `${Object.keys(ref.communes).length} fiches (${littorales.length} communes littorales) : ` +
    `${compte('verifie')} vérifiées, ${compte('indicatif')} indicatives, ${compte('introuvable')} introuvables, ${Object.values(ref.communes).filter((c) => c.reluLe).length} relues ; ` +
    `${Object.keys(ref.departements).length} départements`,
)
if (horsTop.length) {
  console.error(
    `Classement de l'été à refaire (npm run top) : ${horsTop.map((c) => c.id).join(', ')}`,
  )
  process.exit(1)
}
