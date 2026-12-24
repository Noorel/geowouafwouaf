/** Minuscules sans accents ni ponctuation, pour comparer des noms saisis à la main. */
export const normaliser = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/œ/gi, 'oe')
    .replace(/[^a-z0-9]+/gi, ' ')
    .toLowerCase()
    .trim()

/** Entrées contenant tous les mots, celles qui commencent par la saisie d'abord. */
export function chercher<T extends { texte: string }>(index: T[], saisie: string, max = 12): T[] {
  const mots = normaliser(saisie)
  if (mots.length < 2) return []
  return index
    .filter((x) => mots.split(' ').every((m) => x.texte.includes(m)))
    .sort((a, b) => Number(b.texte.startsWith(mots)) - Number(a.texte.startsWith(mots)))
    .slice(0, max)
}

/** Les plus proches d'un point, de la plus près à la plus loin. */
export const plusProches = <T>(
  liste: T[],
  [x, y]: [number, number],
  centre: (e: T) => [number, number],
  max = 8,
): T[] =>
  liste
    .map((e) => ({ e, d: Math.hypot(centre(e)[0] - x, centre(e)[1] - y) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, max)
    .map(({ e }) => e)
