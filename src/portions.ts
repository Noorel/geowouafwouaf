import type Geometry from 'ol/geom/Geometry'
import MultiPolygon from 'ol/geom/MultiPolygon.js'
import Polygon from 'ol/geom/Polygon.js'
import { fromLonLat, getPointResolution } from 'ol/proj.js'

type XY = [number, number]

/** Garde la partie d'un anneau située du bon côté d'une droite (Sutherland-Hodgman). */
function couper(anneau: XY[], cote: (p: XY) => number): XY[] {
  const sortie: XY[] = []
  anneau.forEach((p, i) => {
    const q = anneau[(i + 1) % anneau.length]!
    const [a, b] = [cote(p), cote(q)]
    if (a >= 0) sortie.push(p)
    if (a >= 0 !== b >= 0) {
      const k = a / (a - b)
      sortie.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k])
    }
  })
  return sortie
}

/**
 * Portion d'une plage comprise entre deux repères de la côte (longitude, latitude).
 * La plage est coupée d'équerre à la ligne des repères, dans une bande de part et d'autre.
 * Emprise inconnue (point) : une bande étroite entre les repères. Rien en commun : null.
 */
export function decouper(plage: Geometry, entre: [XY, XY]): Polygon | MultiPolygon | null {
  const [a, b] = entre.map((p) => fromLonLat(p)) as [XY, XY]
  const long = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (!long) return null
  const metre = 1 / getPointResolution('EPSG:3857', 1, a)
  const u: XY = [(b[0] - a[0]) / long, (b[1] - a[1]) / long]
  const le = (p: XY) => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]
  const travers = (p: XY) => (p[1] - a[1]) * u[0] - (p[0] - a[0]) * u[1]

  if (!(plage instanceof Polygon || plage instanceof MultiPolygon)) {
    const l = 20 * metre
    const n: XY = [-u[1] * l, u[0] * l]
    const coins: XY[] = [
      [a[0] + n[0], a[1] + n[1]],
      [b[0] + n[0], b[1] + n[1]],
      [b[0] - n[0], b[1] - n[1]],
      [a[0] - n[0], a[1] - n[1]],
    ]
    return new Polygon([[...coins, coins[0]!]])
  }

  const demi = Math.max(250 * metre, long * 0.6)
  const cotes = [
    (p: XY) => le(p),
    (p: XY) => long - le(p),
    (p: XY) => demi - travers(p),
    (p: XY) => demi + travers(p),
  ]
  const polygones = plage instanceof Polygon ? [plage.getCoordinates()] : plage.getCoordinates()
  const coupes = polygones
    .map((anneaux) =>
      anneaux
        .map((anneau) =>
          cotes.reduce<XY[]>(
            couper,
            anneau.slice(0, -1).map((c) => [c[0]!, c[1]!] as XY),
          ),
        )
        .filter((r) => r.length > 2)
        .map((r) => [...r, r[0]!]),
    )
    .filter((anneaux) => anneaux.length)
  return coupes.length ? new MultiPolygon(coupes) : null
}
