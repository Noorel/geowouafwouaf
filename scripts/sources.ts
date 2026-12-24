/**
 * Signale les sources qui ont changé ou disparu depuis le dernier passage.
 *   npm run sources              compare et affiche les différences
 *   npm run sources -- valider   enregistre l'état actuel comme référence, une fois les fiches revues
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import type { Referentiel } from '../src/regles.ts'
import { permis } from './robots.ts'

const FICHIER = 'empreintes.json'
const ref: Referentiel = JSON.parse(readFileSync('public/data/regles.json', 'utf8'))
const avant: Record<string, string> = existsSync(FICHIER)
  ? JSON.parse(readFileSync(FICHIER, 'utf8'))
  : {}

const fiches = new Map<string, string[]>()
const noter = (url: string, nom: string) => fiches.set(url, [...(fiches.get(url) ?? []), nom])
for (const c of Object.values(ref.communes)) for (const s of c.sources) noter(s.url, `${c.nom} (${c.insee})`) // prettier-ignore
for (const d of Object.values(ref.departements)) for (const s of d.sources) noter(s.url, `dép. ${d.dep}`) // prettier-ignore

/** PDF ou image : tout le fichier. Page web : seulement les phrases sur les animaux, le reste bouge sans cesse. */
async function empreinte(url: string): Promise<string> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (!r.ok) return `erreur ${r.status}`
    const octets = Buffer.from(await r.arrayBuffer())
    const image = r.headers.get('content-type')?.startsWith('image/')
    if (image || octets.subarray(0, 5).toString() === '%PDF-') return hacher(octets)
    const phrases = octets
      .toString()
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, '\n')
      .split(/\n|(?<=\.)\s/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => /chien|anima(l|ux)|laisse|\bdogs?\b|\bpets?\b/i.test(l))
    return phrases.length ? hacher([...new Set(phrases)].sort().join('\n')) : 'aucune mention'
  } catch {
    return 'injoignable'
  }
}
/** robots.txt du site ; vide s'il n'y en a pas. Certains sites renvoient leur page d'accueil à la place. */
async function consignes(origine: string): Promise<string> {
  try {
    const r = await fetch(`${origine}/robots.txt`, { signal: AbortSignal.timeout(10_000) })
    // Illisible : le site ne veut pas de robot, ou est en panne. On n'insiste pas.
    if (r.status === 401 || r.status === 403 || r.status >= 500) return 'User-agent: *\nDisallow: /'
    const t = r.ok ? await r.text() : ''
    return /<html/i.test(t) ? '' : t
  } catch {
    return ''
  }
}
const hacher = (x: Buffer | string) => createHash('sha256').update(x).digest('hex').slice(0, 16)

// Un site à la fois par hébergeur, pour ne pas solliciter une mairie en rafale.
const parHote = [...Map.groupBy(fiches.keys(), (u) => new URL(u).hostname).values()]
const apres: Record<string, string> = {}
await Promise.all(
  Array.from({ length: 12 }, async () => {
    for (let urls = parHote.pop(); urls; urls = parHote.pop()) {
      const robots = await consignes(new URL(urls[0]!).origin)
      for (const u of urls)
        apres[u] = permis(robots, u) ? await empreinte(u) : 'à vérifier à la main (robots.txt)'
    }
  }),
)

if (process.argv[2] === 'valider') {
  // Une panne passagère ne doit pas effacer la dernière empreinte connue.
  const panne = (e: string) => /^(erreur|injoignable|à vérifier)/.test(e)
  const bilan = Object.keys(apres).sort().map((u) => [u, panne(apres[u]!) ? (avant[u] ?? apres[u]!) : apres[u]!]) // prettier-ignore
  writeFileSync(FICHIER, JSON.stringify(Object.fromEntries(bilan), null, 1) + '\n')
}
let ecarts = 0
for (const [url, e] of Object.entries(apres)) {
  const pb = /^[0-9a-f]{16}$/.test(e) ? (avant[url] && avant[url] !== e ? 'MODIFIÉE' : '') : e
  if (!pb) continue
  ecarts++
  console.log(`${pb} : ${url}\n    ${fiches.get(url)!.join(', ')}`)
}
console.log(`${fiches.size} sources, ${ecarts} à regarder`)
