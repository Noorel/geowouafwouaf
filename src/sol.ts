export type Sol = 'sable' | 'galets' | 'mixte' | 'rochers'

export const SOLS: Record<Sol, string> = {
  sable: 'Sable',
  galets: 'Galets ou graviers',
  mixte: 'Sable et galets',
  rochers: 'Rochers',
}

/** Nature du sol d'après l'attribut `surface` d'OpenStreetMap ; null si elle n'est pas parlante. */
export function solOsm(surface = ''): Sol | null {
  const sable = /sand/i.test(surface)
  const galets = /pebble|gravel|cobblestone|shingle|galet|\bstones?\b/i.test(surface)
  if (sable && galets) return 'mixte'
  if (sable) return 'sable'
  if (galets) return 'galets'
  return /rock/i.test(surface) ? 'rochers' : null
}

/** D'où vient l'information : un objet OpenStreetMap (« w123 ») ou l'estran de l'IGN. */
export function sourceSol(de: string): { nom: string; url: string } {
  if (de === 'ign') return { nom: 'IGN, BD TOPO', url: 'https://geoservices.ign.fr/bdtopo' }
  const type = { n: 'node', w: 'way', r: 'relation' }[de[0]!]
  return { nom: 'OpenStreetMap', url: `https://www.openstreetmap.org/${type}/${de.slice(1)}` }
}

/** Côté en pixels CSS. OpenLayers recale les motifs tous les 512 px : il doit en être un diviseur. */
const COTE = 64

/** Carreau répétable : la couleur du statut, et par-dessus des grains, des galets ou des rochers. */
export function carreau(sol: Sol, fond: string, densite = 1): HTMLCanvasElement {
  const toile = document.createElement('canvas')
  toile.width = toile.height = COTE * densite
  const c = toile.getContext('2d')!
  c.scale(densite, densite)
  c.fillStyle = fond
  c.fillRect(0, 0, COTE, COTE)
  c.strokeStyle = c.fillStyle = 'rgb(18 48 42 / 0.75)'
  c.lineWidth = 1.4

  // Hasard figé : le dessin est le même d'une plage à l'autre.
  let graine = 7
  const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647
  /** Un dessin par case de grille, décalé au hasard et répété de l'autre côté des bords. */
  const semer = (pas: number, dessin: () => (x: number, y: number) => void, garde = () => true) => {
    for (let x = 0; x < COTE; x += pas)
      for (let y = 0; y < COTE; y += pas) {
        const [px, py] = [x + pas * (0.3 + hasard() * 0.4), y + pas * (0.3 + hasard() * 0.4)]
        const d = dessin()
        if (!garde()) continue
        for (const i of [-COTE, 0, COTE]) for (const j of [-COTE, 0, COTE]) d(px + i, py + j)
      }
  }
  const grain = () => (x: number, y: number) => {
    c.beginPath()
    c.arc(x, y, 1.1, 0, 7)
    c.fill()
  }
  const galet = () => {
    const [a, b, tour] = [4 + hasard() * 2, 2.8 + hasard(), hasard() * 3]
    return (x: number, y: number) => {
      c.beginPath()
      c.ellipse(x, y, a, b, tour, 0, 7)
      c.stroke()
    }
  }
  const rocher = () => {
    const l = 5 + hasard() * 3
    return (x: number, y: number) => {
      c.beginPath()
      c.moveTo(x - l, y + 3)
      c.lineTo(x - l * 0.4, y - 4)
      c.lineTo(x + l * 0.3, y - 1.5)
      c.lineTo(x + l, y + 3)
      c.stroke()
    }
  }
  if (sol === 'sable') semer(8, grain)
  if (sol === 'galets') semer(16, galet)
  if (sol === 'rochers') semer(16, rocher)
  if (sol === 'mixte') {
    semer(8, grain, () => hasard() < 0.6)
    semer(32, galet)
  }
  return toile
}
