import { expect, it } from 'vitest'
import { heure, jour, versHeure, versJour, versRang } from '../affichage'
import { chercher, normaliser } from '../recherche'
import { sourcesDe, type Source } from '../regles'

it('écrit les jours et les heures en français', () => {
  expect(jour('07-01')).toBe('1er juillet')
  expect(jour('12-24')).toBe('24 décembre')
  expect(heure('09:00')).toBe('9 h')
  expect(heure('18:30')).toBe('18 h 30')
  expect(heure('00:00')).toBe('0 h')
  expect(heure('24:00')).toBe('24 h')
})

it('convertit chaque jour de l’année dans les deux sens, 29 février compris', () => {
  expect([versJour(0), versJour(59), versJour(365)]).toEqual(['01-01', '02-29', '12-31'])
  for (let i = 0; i < 366; i++) expect(versRang(versJour(i))).toBe(i)
  expect(versHeure(1410)).toBe('23:30')
})

it('cherche sans tenir compte des accents, tirets et ligatures', () => {
  expect(normaliser('  Île-d’Œssant ')).toBe('ile d oessant')
  const index = ['Le Touquet', 'Étretat', 'Plage d’Étretat'].map((n) => ({ texte: normaliser(n) }))
  expect(chercher(index, 'ETRETAT').map((x) => x.texte)).toEqual(['etretat', 'plage d etretat'])
  expect(chercher(index, 'e')).toEqual([])
})

it('rend à chaque règle sa source, ou toutes si le lien manque', () => {
  const sources = ['a', 'b'].map((url): Source => ({ type: 'arrete', url, titre: url }))
  expect(sourcesDe([{ statut: 'interdit', source: 'b' }], sources)).toEqual([sources[1]])
  expect(sourcesDe([{ statut: 'interdit' }], sources)).toEqual(sources)
})
