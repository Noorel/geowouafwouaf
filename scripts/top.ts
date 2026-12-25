/**
 * Classe les plages ouvertes aux chiens les soirs d'été par proximité, à pied, d'une boulangerie et
 * d'un glacier : 50 villes et leurs plages, dans public/data/top.json.
 *   npm run top
 * Commerces : complements/commerces.json (OpenStreetMap). Trajets : itinéraires de l'IGN, gardés dans
 * complements/trajets.json ; seuls les trajets nouveaux sont demandés, un par un.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as attendre } from 'node:timers/promises'
import GeoJSON from 'ol/format/GeoJSON.js'
import type Geometry from 'ol/geom/Geometry.js'
import LineString from 'ol/geom/LineString.js'
import MultiPolygon from 'ol/geom/MultiPolygon.js'
import Polygon from 'ol/geom/Polygon.js'
import { toLonLat } from 'ol/proj.js'
import { getDistance } from 'ol/sphere.js'
import { partiesEte, zonesPartielles, type Classee, type Partie } from '../src/ete.ts'
import { decouper } from '../src/portions.ts'
import { normaliser } from '../src/recherche.ts'
import type { Referentiel } from '../src/regles.ts'

type XY = [number, number]
interface Magasin {
  osm: string
  nom?: string
  point: XY
  boulangerie?: true
  glacier?: true
}
const VILLES = 50
/** Plages mesurées par ville, les plus proches des commerces à vol d'oiseau. */
const PAR_VILLE = 6
/** Plages où deux textes officiels se contredisent : elles restent classées, avec un avertissement. */
const LA_TRANCHE =
  'La mairie se contredit : son arrêté admet les chiens en laisse, sa page Pavillon Bleu les dit interdits. Suivre le panneau à l’entrée.'
const DOUTE: Record<string, string> = {
  w40297783: LA_TRANCHE, // Grande Plage
  w111550691: LA_TRANCHE, // la Grière
  w293201993: LA_TRANCHE, // la Porte des Îles
}
/** Un trajet qui prend un bateau ne compte pas ; l'IGN nomme ces liaisons « Étel : le Magouër ». */
const BATEAU = 99_999
/** À vol d'oiseau, en mètres. Au-delà de 900 m, un commerce plus proche peut manquer à la liste. */
const PORTEE = 1000
/** À pied, en mètres : au-delà, un commerce n'est plus proche. */
const MARCHE = 1000
const TRAJETS = 'complements/trajets.json'

const lire = (f: string) => JSON.parse(readFileSync(f, 'utf8'))
const ref: Referentiel = lire('public/data/regles.json')
const magasins: { extraitLe: string; commerces: Magasin[] } = lire('complements/commerces.json')
const trajets: Record<string, number> = existsSync(TRAJETS) ? lire(TRAJETS) : {}

/** Point tous les 25 m environ sur le contour. */
function contour(g: Geometry): XY[] {
  const polygones = g instanceof MultiPolygon ? g.getPolygons() : g instanceof Polygon ? [g] : []
  return polygones.flatMap((p) =>
    p.getCoordinates().flatMap((anneau) => {
      const ligne = new LineString(anneau)
      const n = Math.max(4, Math.ceil(ligne.getLength() / 35))
      return Array.from({ length: n }, (_, i) => ligne.getCoordinateAt(i / n) as XY)
    }),
  )
}

/** Mètres à pied, bouts hors du réseau compris, et jamais moins que la ligne droite. */
async function aPied(a: XY, b: XY): Promise<number> {
  const cle = `${a}>${b}`
  if (trajets[cle] !== undefined) return trajets[cle]
  const q = new URLSearchParams({ resource: 'bdtopo-osrm', profile: 'pedestrian', optimization: 'shortest', start: `${a}`, end: `${b}`, getSteps: 'true' }) // prettier-ignore
  for (let essai = 1; ; essai++) {
    await attendre(450 * essai ** 2)
    const r = await fetch(`https://data.geopf.fr/navigation/itineraire?${q}`)
    if (r.ok) {
      const { distance, geometry, portions } = await r.json()
      const ligne: XY[] = geometry.coordinates
      const bouts = getDistance(a, ligne[0]!) + getDistance(ligne.at(-1)!, b)
      const bateau = portions.some((p: { steps: { attributes: object }[] }) => p.steps.some((s) => / : /.test(JSON.stringify(s.attributes)))) // prettier-ignore
      const m = bateau ? BATEAU : Math.round(Math.max(distance + bouts, getDistance(a, b)))
      trajets[cle] = m
      writeFileSync(TRAJETS, JSON.stringify(trajets, null, 0).replaceAll(',"', ',\n"') + '\n')
      return m
    }
    if (essai === 5) throw new Error(`itinéraire ${cle} : ${r.status}`)
  }
}

interface Depart {
  id: string
  nom: string | null
  insee: string
  partie: Partie
  points: XY[]
}
const departs: Depart[] = []
const ecartees = new Set<string>()
for (const f of new GeoJSON({ featureProjection: 'EPSG:3857' }).readFeatures(
  readFileSync('public/data/plages.json', 'utf8'),
)) {
  const [id, insee, g] = [f.get('id'), f.get('insee'), f.getGeometry() as Geometry]
  const commune = ref.communes[insee]
  // Un point donne une position approchée : la distance ne voudrait rien dire.
  if (commune?.fiabilite !== 'verifie' || !f.get('littoral') || f.get('approchee')) continue
  if (!(g instanceof Polygon || g instanceof MultiPolygon)) continue
  const zones = zonesPartielles(commune, id)
  const parties = partiesEte(commune, id, ref.departements[f.get('dep')])
  if (!parties.length && zones.some((z) => !z.entre)) ecartees.add(`${commune.nom} ${id}`)
  const situees = zones.flatMap((z) => (z.entre && decouper(g, z.entre)) || [])
  for (const partie of parties) {
    const forme = partie.zone ? decouper(g, partie.zone.entre!) : g
    if (!forme) continue
    const points = contour(forme)
      .filter((p) => partie.zone || !situees.some((s) => s.intersectsCoordinate(p)))
      .map((p) => toLonLat(p).map((n) => Number(n.toFixed(5))) as XY)
    if (points.length) departs.push({ id, nom: f.get('nom'), insee, partie, points })
  }
}

/** Commerces du genre voulu, chacun avec son point de plage le plus proche. */
function proches(d: Depart, genre: 'boulangerie' | 'glacier') {
  return magasins.commerces
    .filter((c) => c[genre] && Math.abs(c.point[1] - d.points[0]![1]) < 0.2)
    .map((c) => {
      const vus = d.points.map((p) => ({ p, m: getDistance(p, c.point) }))
      vus.sort((a, b) => a.m - b.m)
      return { c, vol: vus[0]!.m, vus }
    })
    .filter((x) => x.vol <= PORTEE)
    .sort((a, b) => a.vol - b.vol)
}
type Proche = ReturnType<typeof proches>[number]

/** Le plus court trajet vers les trois commerces les plus proches, depuis six points de la plage. */
async function meilleur(liste: Proche[]) {
  let mieux: { c: Magasin; m: number } | undefined
  for (const { c, vol, vus } of liste.slice(0, 3)) {
    if (mieux && vol >= mieux.m) break
    // Le point le plus proche peut être coupé des chemins : ses voisins servent de recours.
    for (const i of [0, 2, 5, 9, 14, 20]) {
      const v = vus[i]
      if (!v || (mieux && v.m >= mieux.m)) break
      const m = await aPied(v.p, c.point)
      if (!mieux || m < mieux.m) mieux = { c, m }
    }
  }
  return mieux!
}
const fiche = ({ c, m }: { c: Magasin; m: number }) => ({ nom: c.nom, osm: c.osm, m })

interface Mesuree {
  insee: string
  nom: string | null
  /** Vrai si les deux commerces sont proches. */
  deux: boolean
  /** Trajet vers le plus loin des commerces proches. */
  loin: number
  classee: Classee
}
const candidats = departs
  .map((d) => ({ ...d, b: proches(d, 'boulangerie'), g: proches(d, 'glacier') }))
  .filter((d) => d.b.length || d.g.length)
const communes = [...Map.groupBy(candidats, (d) => d.insee).values()]
const mesurees: Mesuree[] = []

async function mesurer() {
  for (let ds = communes.pop(); ds; ds = communes.pop()) {
    // Celles qui ont les deux d'abord, puis la plus proche des commerces.
    const vol = (d: (typeof ds)[number]) =>
      Math.max(d.b[0]?.vol ?? 0, d.g[0]?.vol ?? 0) + (d.b.length && d.g.length ? 0 : PORTEE)
    for (const d of ds.sort((a, b) => vol(a) - vol(b)).slice(0, PAR_VILLE)) {
      const pres = async (liste: Proche[]) => {
        const x = liste.length ? await meilleur(liste) : undefined
        return x && x.m <= MARCHE ? fiche(x) : undefined
      }
      const [boulangerie, glacier] = [await pres(d.b), await pres(d.g)]
      if (!boulangerie && !glacier) continue
      const classee = { id: d.id, zone: d.partie.zone?.nom, boulangerie, glacier, doute: DOUTE[d.id] } // prettier-ignore
      const loin = Math.max(boulangerie?.m ?? 0, glacier?.m ?? 0)
      mesurees.push({ insee: d.insee, nom: d.nom, deux: !!boulangerie && !!glacier, loin, classee })
    }
  }
}
// Deux files, au rythme que l'IGN accepte.
await Promise.all([mesurer(), mesurer()])

// À égalité, la plage qui a un nom passe devant un tracé voisin qui n'en a pas.
mesurees.sort(
  (a, b) =>
    Number(b.deux) - Number(a.deux) ||
    a.loin - b.loin ||
    Number(!a.nom) - Number(!b.nom) ||
    a.classee.id.localeCompare(b.classee.id),
)
const parVille = new Map<string, Mesuree[]>()
const endroits = new Map<string, string>()
for (const m of mesurees) {
  const { insee, nom, classee } = m
  const ville = parVille.get(insee) ?? []
  // Une plage à cheval sur deux villes, ou un tracé qui en double un autre, ne compte qu'une fois.
  const endroit = `${classee.boulangerie?.osm} ${classee.glacier?.osm}`
  const deja = endroits.get(endroit)
  const double = ville.some(
    (x) => x.classee.id === classee.id || (nom && normaliser(x.nom ?? '') === normaliser(nom)),
  )
  if ((deja && (deja !== insee || !nom)) || double) continue
  endroits.set(endroit, insee)
  parVille.set(insee, [...ville, m])
}
const retenues = [...parVille.values()].slice(0, VILLES)
const plages = retenues.flat().map((m) => m.classee)
writeFileSync('public/data/top.json', JSON.stringify({ commercesLe: magasins.extraitLe, plages }, null, 1) + '\n') // prettier-ignore
retenues.forEach(
  (ms, i) =>
  console.log(i + 1, ref.communes[ms[0]!.insee]!.nom, ms[0]!.deux ? 'les deux' : ms[0]!.classee.glacier ? 'glacier' : 'boulangerie', ms[0]!.loin, ms.map((m) => `${m.nom ?? m.classee.id} ${m.loin}`)), // prettier-ignore
)
console.log(`${ecartees.size} plages écartées, faute de situer une zone à autre règle :`)
console.log([...ecartees].join(', '))
