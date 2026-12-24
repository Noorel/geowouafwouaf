import { expect, test } from 'vitest'
import { solOsm, sourceSol } from '../sol'

test.each([
  ['sand', 'sable'],
  ['white_sand', 'sable'],
  ['pebblestone', 'galets'],
  ['fine_gravel', 'galets'],
  ['stone', 'galets'],
  ['gravel;sand', 'mixte'],
  ['bare_rock', 'rochers'],
  ['paving_stones', null],
  ['grass', null],
  [undefined, null],
])('surface %s → %s', (surface, sol) => expect(solOsm(surface)).toBe(sol))

test('la source du sol mène à l’objet OpenStreetMap', () => {
  expect(sourceSol('w42').url).toBe('https://www.openstreetmap.org/way/42')
  expect(sourceSol('ign').nom).toContain('IGN')
})
