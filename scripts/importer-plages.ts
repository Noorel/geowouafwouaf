/**
 * Construit public/data/plages.json et communes.json à partir d'OpenStreetMap et de la liste officielle des
 * sites de baignade. Usage : npm run import:plages -- <dossier contenant osm.json, zones.json,
 * ign.json, estran.json, bain.csv, com.geojson> [dossier de sortie, public/data par défaut]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import GeoJSON from 'ol/format/GeoJSON.js'
import { LineString, MultiPolygon, Point, Polygon, type Geometry } from 'ol/geom.js'
import {
  buffer,
  containsXY,
  extend,
  getCenter,
  getHeight,
  getWidth,
  type Extent,
} from 'ol/extent.js'
import { fromLonLat, getPointResolution, toLonLat } from 'ol/proj.js'
import { getDistance } from 'ol/sphere.js'
import VectorSource from 'ol/source/Vector.js'
import Feature from 'ol/Feature.js'
import { intersection, union } from 'polyclip-ts'
import { solOsm, type Sol } from '../src/sol.ts'

const dossier = process.argv[2]
if (!dossier) throw new Error('Dossier des sources manquant')
const sortie = process.argv[3] ?? 'public/data'

type XY = [number, number]
interface LatLon {
  lat: number
  lon: number
}
interface ElementOsm {
  type: string
  id: number
  lat?: number
  lon?: number
  geometry?: LatLon[]
  bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number }
  members?: { role: string; geometry?: LatLon[] }[]
  tags?: Record<string, string>
}
interface Plage {
  id: string
  nom: string | null
  /** Plage nommée la plus proche, pour situer une plage qui n'a pas de nom. */
  pres?: string
  insee: string
  commune: string
  dep: string
  eau: string | null
  /** Site déclaré à l'UE pour la baignade (liste officielle 2026). */
  baignade: boolean
  /** Plage de mer : sert à dresser la liste des communes littorales à documenter. */
  littoral: boolean
  /** Emprise reprise d'une zone de sable, de galets ou de baignade voisine, faute de tracé de plage. */
  approchee?: true
  sol?: Sol
  /** Objet OpenStreetMap ou « ign » dont vient `sol` (voir sourceSol). */
  solDe?: string
}

const m = (p: LatLon): XY => fromLonLat([p.lon, p.lat]) as XY

const PETITS = new Set('a au aux d de des du en et l la le les sous sur'.split(' '))
/** « PLAGE DE L'OCÉAN » → « Plage de l'Océan ». Un nom déjà en minuscules est laissé tel quel. */
function casse(nom: string): string {
  const n = nom.trim().replace(/\s+/g, ' ')
  if (n !== n.toUpperCase()) return n
  return n
    .toLowerCase()
    .replace(/\p{L}+/gu, (m, i) => (i && PETITS.has(m) ? m : m[0]!.toUpperCase() + m.slice(1)))
}

/** Assemble des tronçons bout à bout en anneaux fermés. */
function anneaux(troncons: XY[][]): XY[][] {
  const reste = troncons.map((t) => [...t])
  const cle = (p: XY | undefined) => p?.join()
  const sortie: XY[][] = []
  while (reste.length) {
    const a = reste.pop()!
    while (cle(a[0]) !== cle(a.at(-1))) {
      const i = reste.findIndex((t) => [cle(t[0]), cle(t.at(-1))].includes(cle(a.at(-1))))
      if (i < 0) break
      const t = reste.splice(i, 1)[0]!
      a.push(...(cle(t[0]) === cle(a.at(-1)) ? t : t.reverse()).slice(1))
    }
    if (a.length > 3 && cle(a[0]) === cle(a.at(-1))) sortie.push(a)
  }
  return sortie
}

function geometrie(e: ElementOsm): Geometry | null {
  if (e.type === 'node') return new Point(m(e as LatLon))
  if (e.type === 'way') {
    const c = e.geometry?.map(m) ?? []
    if (c.length < 2) return null
    const ferme = c.length > 3 && c[0]!.join() === c.at(-1)!.join()
    return ferme ? new Polygon([c]) : new LineString(c)
  }
  const ext = (e.members ?? []).filter((x) => x.role !== 'inner' && x.geometry)
  const r = anneaux(ext.map((x) => x.geometry!.map(m)))
  if (r.length) return new MultiPolygon(r.map((a) => [a]))
  if (!e.bounds) return null
  const { minlat, minlon, maxlat, maxlon } = e.bounds
  return new Point(m({ lat: (minlat + maxlat) / 2, lon: (minlon + maxlon) / 2 }))
}

// --- Communes : grille de 0,1° environ pour ne comparer qu'aux voisines -------------------------
const fmt = new GeoJSON({ dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' })
const PAS = 10_000
const grille = new Map<
  string,
  { code: string; nom: string; dep: string; g: Geometry; ex: Extent }[]
>()
for (const f of fmt.readFeatures(readFileSync(join(dossier, 'com.geojson'), 'utf8'))) {
  const g = f.getGeometry()!
  const ex = g.getExtent() as [number, number, number, number]
  const c = { code: f.get('code'), nom: f.get('nom'), dep: f.get('departement'), g, ex }
  for (let x = Math.floor(ex[0] / PAS); x <= Math.floor(ex[2] / PAS); x++)
    for (let y = Math.floor(ex[1] / PAS); y <= Math.floor(ex[3] / PAS); y++) {
      const k = `${x},${y}`
      if (!grille.has(k)) grille.set(k, [])
      grille.get(k)!.push(c)
    }
}

/** Commune contenant le point, sinon la plus proche à moins de 5 km (l'estran déborde des contours). */
function communeDe(
  [x, y]: XY,
  parmi?: { code: string; nom: string; dep: string; g: Geometry; ex: Extent }[],
) {
  const cx = Math.floor(x / PAS)
  const cy = Math.floor(y / PAS)
  const voisines = new Set(
    parmi ??
      [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => grille.get(`${cx + i},${cy + j}`) ?? [])),
  )
  let mieux: { code: string; nom: string; dep: string; g: Geometry; ex: Extent } | null = null
  let dMin = 5000
  for (const c of voisines) {
    if (containsXY(c.ex, x, y) && c.g.intersectsCoordinate([x, y])) return c
    const p = c.g.getClosestPoint([x, y])
    const d = Math.hypot(p[0]! - x, p[1]! - y)
    if (d < dMin) [dMin, mieux] = [d, c]
  }
  return mieux
}

const centre = (g: Geometry): XY =>
  (g instanceof Polygon
    ? g.getInteriorPoint().getCoordinates()
    : g instanceof MultiPolygon
      ? g.getInteriorPoints().getCoordinates()[0]!
      : getCenter(g.getExtent())
  ).slice(0, 2) as XY

// --- Plages à cheval sur plusieurs communes -------------------------------------------------------
// Chaque commune a sa règle : la plage est coupée à la limite, à 10 m près. Un débord de moins de 60 m de côte
// reste à la commune principale.
type Poly = XY[][]
type Trouvee = { p: Plage; g: Geometry; c: XY }
type Com = NonNullable<ReturnType<typeof communeDe>>
/** Longueur du contour dans chaque commune, relevée tous les `pas` mètres. */
function partages(anneau: XY[], pas: number, echelle: number, parmi?: Com[]) {
  const n = new Map<Com, number>()
  for (let i = 1; i < anneau.length; i++) {
    const [a, b] = [anneau[i - 1]!, anneau[i]!]
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) * echelle
    const k = Math.max(1, Math.ceil(l / pas))
    for (let j = 0; j < k; j++) {
      const c = communeDe([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k], parmi)
      if (c) n.set(c, (n.get(c) ?? 0) + l / k)
    }
  }
  return n
}
/** Réduit `x` à sa commune et rend les morceaux des communes voisines. */
function partager(x: Trouvee): Trouvee[] {
  if (!(x.g instanceof Polygon || x.g instanceof MultiPolygon)) return []
  const polys = (x.g instanceof Polygon ? [x.g.getCoordinates()] : x.g.getCoordinates()) as Poly[]
  const echelle = getPointResolution('EPSG:3857', 1, x.c)
  const contour = new Map<Com, number>()
  for (const [a] of polys)
    for (const [c, l] of partages(a!, 20, echelle)) contour.set(c, (contour.get(c) ?? 0) + l)
  const ici = communeDe(x.c)!
  const parmi = [...contour].filter(([c, l]) => c === ici || l / 2 >= 60).map(([c]) => c)
  if (parmi.length < 2) return []
  const parts = new Map<Com, Poly[]>()
  const reste = [...polys]
  while (reste.length) {
    const q = reste.pop()!
    const e = new Polygon(q).getExtent() as [number, number, number, number]
    const [w, h] = [getWidth(e), getHeight(e)]
    const n = partages(q[0]!, 10, echelle, parmi)
    if (n.size > 1 && Math.max(w, h) * echelle > 10) {
      const [mx, my] = w > h ? [e[0] + w / 2, e[3]] : [e[2], e[1] + h / 2]
      const boite = (x0: number, y0: number, x1: number, y1: number): Poly => [
        [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
          [x0, y0],
        ],
      ]
      reste.push(...intersection(q, boite(e[0], e[1], mx, my)))
      reste.push(
        ...intersection(q, w > h ? boite(mx, e[1], e[2], e[3]) : boite(e[0], my, e[2], e[3])),
      )
      continue
    }
    const [com] = [...n].sort((a, b) => b[1] - a[1])[0] ?? [ici]
    if (!parts.has(com)) parts.set(com, [])
    parts.get(com)!.push(q)
  }
  const forme = (q: Poly[]) => {
    const u = union(q[0]!, ...q.slice(1))
    return u.length === 1 ? new Polygon(u[0]!) : new MultiPolygon(u)
  }
  const miens = parts.get(ici)
  if (!miens) return []
  const autres = [...parts]
    .filter(([com]) => com !== ici)
    .map(([com, q]) => {
      const g = forme(q)
      const p: Plage = { ...x.p, id: `${x.p.id}-${com.code}`, nom: null, insee: com.code }
      Object.assign(p, { commune: com.nom, dep: com.dep, eau: null, baignade: false })
      if (x.p.nom) p.pres = x.p.nom
      return { p, g, c: centre(g) }
    })
  x.g = forme(miens)
  x.c = centre(x.g)
  return autres
}

// --- OpenStreetMap -------------------------------------------------------------------------------
const plages: Trouvee[] = []
let horsCommune = 0
const osm: { elements: ElementOsm[] } = JSON.parse(readFileSync(join(dossier, 'osm.json'), 'utf8'))
for (const e of osm.elements) {
  const g = geometrie(e)
  if (!g) continue
  const c = centre(g)
  const com = communeDe(c)
  if (!com) {
    if (process.env.DEBUG) console.log(e.type, e.id, toLonLat(c), e.tags?.name)
    horsCommune++
    continue
  }
  const t = e.tags ?? {}
  const id = `${e.type[0]}${e.id}`
  const sol = solOsm(t.surface ?? t.beach)
  plages.push({
    p: {
      id,
      nom: t['name:fr'] ?? t.name ?? null,
      insee: com.code,
      commune: com.nom,
      dep: com.dep,
      eau: null,
      baignade: false,
      littoral: false,
      ...(sol && { sol, solDe: id }),
    },
    g,
    c,
  })
}
const nbOsm = plages.length
const morceaux = new Set(plages.flatMap(partager))
plages.push(...morceaux)

// --- Sites de baignade officiels -----------------------------------------------------------------
// Le fichier mélange deux encodages : noms en CP850, autres colonnes en Latin-1.
const CP850 =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0'
const cp850 = (latin1: string) =>
  latin1.replace(/[\x80-\xff]/g, (c) => CP850[c.charCodeAt(0) - 128]!)
const csv = readFileSync(join(dossier, 'bain.csv'), 'latin1')
const parInsee = Map.groupBy(plages, (x) => x.p.insee)
const noms = new Map([...grille.values()].flat().map((c) => [c.code, c.nom]))
let rattaches = 0
let ajoutees = 0
for (const ligne of csv.split('\r\n').slice(1).filter(Boolean)) {
  const v = ligne.split(';')
  const [code, nom, insee, commune, eau] = [v[3]!, cp850(v[6]!), v[7]!, cp850(v[8]!), v[10]!]
  if (v[5]!.includes('supprimé')) continue
  const ll = [v[11]!, v[12]!].map((s) => Number(s.replace(',', '.'))) as XY
  if (!ll.every(Number.isFinite) || !(ll[0] || ll[1])) continue
  const xy = fromLonLat(ll) as XY
  // Plage OSM de la même commune à moins de 150 m du point de prélèvement.
  let mieux: (typeof plages)[number] | undefined
  let dMin = 150
  for (const x of parInsee.get(insee) ?? []) {
    // Un morceau de plage voisine prend l'identifiant du site déclaré, que les fiches citent : un seul par morceau.
    if (morceaux.has(x) && x.p.baignade) continue
    const q = x.g.intersectsCoordinate(xy) ? xy : (x.g.getClosestPoint(xy).slice(0, 2) as XY)
    const d = getDistance(ll, toLonLat(q))
    if (d < dMin) [dMin, mieux] = [d, x]
  }
  if (mieux && morceaux.has(mieux)) mieux.p.id = code
  if (mieux) {
    rattaches++
    mieux.p.nom ??= casse(nom)
    mieux.p.eau = eau
    mieux.p.baignade = true
  } else {
    ajoutees++
    const dep = /^9[78]/.test(insee) ? insee.slice(0, 3) : insee.slice(0, 2)
    plages.push({
      p: {
        id: code,
        nom: casse(nom),
        insee,
        commune: noms.get(insee) ?? casse(commune),
        dep,
        eau,
        baignade: true,
        littoral: false,
      },
      g: new Point(xy),
      c: xy,
    })
  }
}

// --- Noms officiels de la BD TOPO (IGN) ----------------------------------------------------------
const distance = (g: Geometry, xy: XY) =>
  g.intersectsCoordinate(xy)
    ? 0
    : getDistance(toLonLat(xy), toLonLat(g.getClosestPoint(xy).slice(0, 2)))
const cellule = ([x, y]: XY) => `${Math.floor(x / PAS)},${Math.floor(y / PAS)}`
const parCellule = Map.groupBy(plages, (x) => cellule(x.c))
const autour = ([x, y]: XY) =>
  [-1, 0, 1].flatMap((i) =>
    [-1, 0, 1].flatMap((j) => parCellule.get(cellule([x + i * PAS, y + j * PAS])) ?? []),
  )
// Le toponyme va à la plage la plus proche ; si elle a déjà un nom, il la désigne et on s'arrête là.
const nommages = fmt
  .readFeatures(readFileSync(join(dossier, 'ign.json'), 'utf8'))
  .flatMap((f) => {
    const xy = (f.getGeometry() as Point).getCoordinates().slice(0, 2) as XY
    const x = autour(xy)
      .map((x) => ({ x, d: distance(x.g, xy) }))
      .filter(({ d }) => d < 150)
      .sort((a, b) => a.d - b.d)[0]
    return x && !x.x.p.nom ? [{ ...x, nom: f.get('nom') as string }] : []
  })
  .sort((a, b) => a.d - b.d)
let nommees = 0
for (const { x, nom } of nommages) {
  if (x.p.nom) continue
  x.p.nom = nom[0]!.toUpperCase() + nom.slice(1)
  nommees++
}
for (const { p, g, c } of plages) {
  if (p.nom) continue
  const v = autour(c)
    .filter((x) => x.p.nom && x.p.insee === p.insee)
    .map((x) => ({ nom: x.p.nom!, d: distance(g, x.c) }))
    .sort((a, b) => a.d - b.d)[0]
  if (v && v.d < 1000) p.pres = v.nom
}

// --- Emprise des plages connues par un seul point -------------------------------------------------
// La zone doit contenir le point ou en être à moins de 60 m, et ne sert qu'à une plage.
const zonesOsm: ElementOsm[] = JSON.parse(
  readFileSync(join(dossier, 'zones.json'), 'utf8'),
).elements
const zones = zonesOsm
  .filter((e) => !/pitch|playground|horse/.test(e.tags?.leisure ?? '') && !e.tags?.golf)
  .map(geometrie)
  .filter((g) => g instanceof Polygon || g instanceof MultiPolygon)
const candidats = plages
  .filter((x) => x.g instanceof Point)
  .flatMap((x) =>
    zones
      .filter((z) => containsXY(buffer(z.getExtent(), 100), x.c[0], x.c[1]))
      .map((z) => {
        const q = z.intersectsCoordinate(x.c) ? x.c : (z.getClosestPoint(x.c).slice(0, 2) as XY)
        return { x, z, d: getDistance(toLonLat(x.c), toLonLat(q)) }
      }),
  )
  .filter(({ d }) => d < 60)
  .sort((a, b) => a.d - b.d)
const prises = new Set<Geometry>()
for (const { x, z } of candidats) {
  if (x.p.approchee || prises.has(z)) continue
  prises.add(z)
  x.g = z
  x.p.approchee = true
}
plages.push(...plages.filter((x) => x.p.approchee).flatMap(partager))

// --- Nature du sol, quand la plage ne la porte pas ------------------------------------------------
// Zones de sable et de galets d'OpenStreetMap, et estran de la BD TOPO. Les rochers de l'IGN sont écartés :
// ils décrivent ce qui affleure devant la plage. Comparé aux plages dont OpenStreetMap donne le sol,
// l'IGN dit juste à 86 % ; deux sources qui se contredisent ne donnent rien.
const source = (fs: { g: Geometry; sol: Sol; de: string }[]) =>
  new VectorSource({
    features: fs.map(({ g, sol, de }) => new Feature({ geometry: g, sol, de })),
  })
const solsOsm = source(
  zonesOsm.flatMap((e) => {
    const sol = { sand: 'sable', shingle: 'galets' }[e.tags?.natural ?? ''] as Sol | undefined
    const g = sol && !e.tags?.golf && !e.tags?.leisure && geometrie(e)
    return g instanceof Polygon || g instanceof MultiPolygon
      ? [{ g, sol: sol!, de: `${e.type[0]}${e.id}` }]
      : []
  }),
)
const estran = source(
  fmt.readFeatures(readFileSync(join(dossier, 'estran.json'), 'utf8')).flatMap((f) => {
    const nature: string = f.get('nature')
    const sol = nature === 'Sable' ? 'sable' : /galet/i.test(nature) ? 'galets' : null
    return sol ? [{ g: f.getGeometry()!, sol, de: 'ign' }] : []
  }),
)
/** Points répartis sur la plage. */
function semis(g: Geometry): XY[] {
  if (g instanceof Point) return [g.getCoordinates().slice(0, 2) as XY]
  const e = g.getExtent() as [number, number, number, number]
  const pas = Math.max(getWidth(e), getHeight(e)) / 24
  const pts: XY[] = []
  for (let x = e[0] + pas / 2; x < e[2]; x += pas)
    for (let y = e[1] + pas / 2; y < e[3]; y += pas)
      if (g.intersectsCoordinate([x, y])) pts.push([x, y])
  if (pts.length > 7) return pts
  // Plage trop étroite pour la grille : on suit son contour.
  const c = (g as Polygon).getFlatCoordinates()
  const saut = 2 * Math.ceil(c.length / 80)
  for (let i = 0; i < c.length; i += saut) pts.push([c[i]!, c[i + 1]!])
  return pts
}
/** Sol relevé sous chaque point, ou à moins de 30 m ; « mixte » si le second pèse un quart. */
function solAutour(g: Geometry, zones: VectorSource): { sol: Sol; de: string } | null {
  const portee = 30 / getPointResolution('EPSG:3857', 1, getCenter(g.getExtent()))
  const n = new Map<Sol, { n: number; de: string }>()
  for (const p of semis(g)) {
    let dMin = portee
    let f: Feature | undefined
    zones.forEachFeatureInExtent(buffer([...p, ...p], portee), (z) => {
      const zg = z.getGeometry()!
      const q = zg.intersectsCoordinate(p) ? p : zg.getClosestPoint(p)
      const d = Math.hypot(q[0]! - p[0], q[1]! - p[1])
      if (d < dMin) [dMin, f] = [d, z]
    })
    if (!f) continue
    const x = n.get(f.get('sol')) ?? { n: 0, de: f.get('de') }
    x.n++
    n.set(f.get('sol'), x)
  }
  const [a, b] = [...n].sort((a, b) => b[1].n - a[1].n)
  if (!a) return null
  return { sol: b && b[1].n * 3 >= a[1].n ? 'mixte' : a[0], de: a[1].de }
}
for (const { p, g } of plages) {
  if (p.sol) continue
  const [a, b] = [solAutour(g, solsOsm), solAutour(g, estran)]
  if (a && b && a.sol !== b.sol) continue
  const x = a ?? b
  if (x) Object.assign(p, { sol: x.sol, solDe: x.de })
}

// --- Littoral : bords de commune qui ne touchent aucune autre commune, hors frontières terrestres --
const DEPS_COTIERS = new Set(
  '06 11 13 14 17 22 29 2A 2B 30 33 34 35 40 44 50 56 59 62 64 66 76 80 83 85 971 972 973 974 975 976 977 978 986 987 988'.split(
    ' ',
  ),
)
const nbCommunes = new Map<string, number>()
const contours = [...new Set([...grille.values()].flat())].map((c) => {
  const pts = (c.g as Polygon | MultiPolygon).getCoordinates().flat(c.g instanceof Polygon ? 1 : 2)
  return [...new Set((pts as XY[]).map((p) => `${Math.round(p[0])},${Math.round(p[1])}`))]
})
for (const k of contours.flat()) nbCommunes.set(k, (nbCommunes.get(k) ?? 0) + 1)
const cotes = new Map<string, XY[]>()
for (const [k, n] of nbCommunes) {
  if (n > 1) continue
  const p = k.split(',').map(Number) as XY
  const c = `${Math.floor(p[0] / 1000)},${Math.floor(p[1] / 1000)}`
  if (!cotes.has(c)) cotes.set(c, [])
  cotes.get(c)!.push(p)
}
for (const { p, c } of plages) {
  if (!DEPS_COTIERS.has(p.dep)) continue
  const [x, y] = [Math.floor(c[0] / 1000), Math.floor(c[1] / 1000)]
  const presCote = [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => cotes.has(`${x + i},${y + j}`)))
  p.littoral = p.eau ? !/Lac|Rivi/.test(p.eau) : presCote
}

// --- Écriture ------------------------------------------------------------------------------------
/** Tracés d'OpenStreetMap qui ne sont pas des plages, vérifiés un par un. */
const PAS_DES_PLAGES = new Set(['r14058183']) // Hyères : dans l'étang des Pesquiers
const features = plages
  .filter(({ p }) => !PAS_DES_PLAGES.has(p.id))
  .map(({ p, g }) => {
    const s = g instanceof Point ? g : g.simplify(5)
    const vide = extend([Infinity, Infinity, -Infinity, -Infinity], s.getExtent()).some(
      (n) => !Number.isFinite(n),
    )
    return {
      type: 'Feature',
      properties: p,
      geometry: fmt.writeGeometryObject(vide ? g : s, { decimals: 5 }),
    }
  })
writeFileSync(join(sortie, 'plages.json'), JSON.stringify({ type: 'FeatureCollection', features }))

const avecPlage = new Set(plages.map((x) => x.p.insee))
const communes = [...new Set([...grille.values()].flat())]
  .filter((c) => avecPlage.has(c.code))
  .map((c) => ({
    type: 'Feature',
    properties: { insee: c.code, commune: c.nom },
    geometry: fmt.writeGeometryObject(c.g, { decimals: 4 }),
  }))
writeFileSync(
  join(sortie, 'communes.json'),
  JSON.stringify({ type: 'FeatureCollection', features: communes }),
)

console.log({
  osm: nbOsm,
  horsCommune,
  baignadeRattachees: rattaches,
  partagees: morceaux.size,
  baignadeAjoutees: ajoutees,
  nommeesIgn: nommees,
  sansNom: plages.filter((x) => !x.p.nom).length,
  situees: plages.filter((x) => x.p.pres).length,
  emprisesApprochees: prises.size,
  sansEmprise: plages.filter((x) => x.g instanceof Point).length,
  sols: Object.fromEntries(
    [...Map.groupBy(plages, (x) => x.p.sol)].map(([k, v]) => [k ?? 'inconnu', v.length]),
  ),
  total: plages.length,
  contours: communes.length,
  communes: new Set(plages.map((x) => x.p.insee)).size,
  communesLittorales: new Set(plages.filter((x) => x.p.littoral).map((x) => x.p.insee)).size,
})
