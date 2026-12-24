/** Crans du panneau mobile : replié, à mi-hauteur, plein écran. */
export type Cran = 'bas' | 'mi' | 'haut'
export type Hauteurs = Record<Cran, number>

const ORDRE: Cran[] = ['bas', 'mi', 'haut']
/** Un geste plus long que ceci (en pixels) change toujours de cran. */
const ELAN = 40

/** Cran où s'arrête le panneau après un glissé de `dy` pixels, positif vers le haut. */
export function accrocher(depart: Cran, dy: number, h: Hauteurs): Cran {
  const cible = h[depart] + dy
  const proche = ORDRE.reduce((a, b) => (Math.abs(h[b] - cible) < Math.abs(h[a] - cible) ? b : a))
  if (proche !== depart || Math.abs(dy) < ELAN) return proche
  return ORDRE[ORDRE.indexOf(depart) + Math.sign(dy)] ?? depart
}
