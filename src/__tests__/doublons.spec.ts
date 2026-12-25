import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import Polygon from 'ol/geom/Polygon'
import { fromLonLat } from 'ol/proj'
import { expect, it } from 'vitest'
import { sansDoublons } from '../doublons'

const xy = (dx: number) => fromLonLat([-1.47 + dx, 46.35])
const sable = new Feature({
  geometry: new Polygon([[xy(0), xy(0.01), fromLonLat([-1.46, 46.36]), xy(0)]]),
  id: 'sable',
  nom: 'Plage de la Terrière',
  insee: '85294',
})
const point = (id: string, nom: string | null, dx = 0.005, insee = '85294', dy = 0) =>
  new Feature({ geometry: new Point(fromLonLat([-1.47 + dx, 46.35 + dy])), id, nom, insee })

it('ne garde que le polygone quand un point le répète', () => {
  const autre = point('autre', 'Le Neptune')
  const fs = [
    sable,
    point('meme', 'Plage de la Terriere'),
    point('anonyme', null),
    // À plus de 60 m de tout bord.
    point('dedans', 'Plage de la Terrière', 0.007, '85294', 0.003),
    autre,
    point('sansRegle', null),
    point('loin', 'Plage de la Terrière', 0.05),
    point('voisine', 'Plage de la Terrière', 0.005, '85127'),
    point('regle', 'Plage de la Terrière'),
  ]
  const { plages, remplacants } = sansDoublons(fs, (f) =>
    f.get('id') === 'regle' ? 'b' : f.get('id') === 'sansRegle' ? '' : 'a',
  )
  expect(plages.map((f) => f.get('id'))).toEqual(['sable', 'autre', 'loin', 'voisine', 'regle'])
  expect(remplacants.get('meme')).toBe(sable)
  expect(plages.filter((f) => f.get('enNom'))).toEqual([autre])
})
