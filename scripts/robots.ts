const motif = (m: string) =>
  new RegExp(
    '^' +
      m
        .replace(/\$$/, '')
        .split('*')
        .map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*') +
      (m.endsWith('$') ? '$' : ''),
  )

/** Vrai si ce robots.txt ne ferme l'adresse ni à tous les robots, ni à ceux d'Anthropic, qui peuvent lancer ce script. */
export const permis = (robots: string, url: string) =>
  [/^\*$/, /claude|anthropic/i].every((qui) => ouvert(robots, url, qui))

/** La règle la plus longue l'emporte. */
function ouvert(robots: string, url: string, qui: RegExp): boolean {
  const { pathname, search } = new URL(url)
  let agents: string[] = []
  let entete = false
  let retenue = { longueur: -1, ok: true }
  for (const ligne of robots.split('\n')) {
    const [, cle = '', valeur = ''] = /^\s*([\w-]+)\s*:\s*([^#]*?)\s*(#.*)?$/.exec(ligne) ?? []
    const nom = cle.toLowerCase()
    if (nom === 'user-agent') {
      agents = entete ? [...agents, valeur] : [valeur]
      entete = true
    } else if (nom === 'allow' || nom === 'disallow') {
      entete = false
      const ok = nom === 'allow'
      if (!valeur || !agents.some((a) => qui.test(a)) || !motif(valeur).test(pathname + search))
        continue
      if (valeur.length > retenue.longueur || (valeur.length === retenue.longueur && ok))
        retenue = { longueur: valeur.length, ok }
    }
  }
  return retenue.ok
}
