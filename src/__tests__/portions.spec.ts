import { expect, test } from 'vitest'
import Point from 'ol/geom/Point'
import Polygon from 'ol/geom/Polygon'
import { fromLonLat } from 'ol/proj'
import { getArea } from 'ol/sphere'
import { decouper } from '../portions'

/** Plage est-ouest d'environ 1 100 m sur 111 m, près de l'équateur. */
const plage = new Polygon([[[0, 0], [0.01, 0], [0.01, 0.001], [0, 0.001], [0, 0]].map((c) => fromLonLat(c))]) // prettier-ignore

test('la portion couvre la longueur entre les repères, dans un sens comme dans l’autre', () => {
  for (const entre of [
    [
      [0.002, 0.0005],
      [0.007, 0.0005],
    ],
    [
      [0.007, 0.0005],
      [0.002, 0.0005],
    ],
  ] as [[number, number], [number, number]][])
    expect(getArea(decouper(plage, entre)!) / getArea(plage)).toBeCloseTo(0.5, 2)
})

test('des repères hors de la plage ne tracent rien', () => {
  expect(decouper(plage, [[0.02, 0], [0.03, 0]])).toBeNull() // prettier-ignore
})

test('une plage sans emprise donne une bande entre les repères', () => {
  const g = decouper(new Point(fromLonLat([0, 0])), [[0, 0], [0.001, 0]])! // prettier-ignore
  expect(getArea(g)).toBeCloseTo(111 * 40, -3)
})
