import type Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import { getPointResolution } from 'ol/proj'
import { normaliser } from './recherche'

/** Rayon du cercle qui figure une plage connue par un seul point, en mètres. */
export const RAYON = 60

const cle = (f: Feature) =>
  normaliser(f.get('nom') ?? '').replace(/\b(plages?|de|du|des|la|les?|l|d)\b ?/g, '')

/** Le point n'a pas de nom, ou porte celui de la plage. */
const pareil = (plage: Feature, point: Feature) => !point.get('nom') || cle(plage) === cle(point)

/**
 * Plages sans les points que répète un polygone : même commune, mêmes règles, cercle qui le touche.
 * Sans règle à lui, un point de même nom ou sans nom cède aussi : la plage est plus précise.
 * Un point qui porte un autre nom reste, marqué `enNom` : la carte n'en écrit que le nom.
 */
export function sansDoublons(plages: Feature[], regles: (f: Feature) => string) {
  const parCommune = Map.groupBy(
    plages.filter((f) => !(f.getGeometry() instanceof Point)),
    (f) => f.get('insee') as string,
  )
  /** Plage qui remplace chaque point retiré : un ancien lien ouvre encore la bonne. */
  const remplacants = new Map<string, Feature>()
  const gardees = plages.filter((f) => {
    const g = f.getGeometry()
    if (!(g instanceof Point)) return true
    const [x, y] = g.getCoordinates() as [number, number]
    const rayon = RAYON / getPointResolution('EPSG:3857', 1, [x, y])
    const touches = (parCommune.get(f.get('insee')) ?? []).filter((p) => {
      const zone = p.getGeometry()!
      // À l'intérieur, le point le plus proche est sur le contour, donc parfois loin.
      const [a, b] = zone.getClosestPoint([x, y]) as [number, number]
      const touche = zone.intersectsCoordinate([x, y]) || Math.hypot(a - x, b - y) < rayon
      return touche && (regles(p) === regles(f) || (!regles(f) && pareil(p, f)))
    })
    if (!touches.length) return true
    const meme = touches.find((p) => pareil(p, f))
    if (meme) remplacants.set(f.get('id'), meme)
    else f.set('enNom', true)
    return !meme
  })
  return { plages: gardees, remplacants }
}
