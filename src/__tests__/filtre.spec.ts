import { expect, test } from 'vitest'
import { filtreValide, passe } from '../filtre'

test('un groupe sans case cochée laisse tout passer', () => {
  expect(passe([], 'interdit')).toBe(true)
  expect(passe(['autorise'], 'autorise')).toBe(true)
  expect(passe(['sable'], 'interdit', 'sable')).toBe(true)
})

test('« ou » dans un groupe, « et » entre règle et sol', () => {
  const filtre = ['autorise', 'laisse', 'sable'] as const
  expect(passe([...filtre], 'laisse', 'sable')).toBe(true)
  expect(passe([...filtre], 'laisse', 'galets')).toBe(false)
  expect(passe([...filtre], 'laisse')).toBe(false)
  expect(passe([...filtre], 'interdit', 'sable')).toBe(false)
})

test('un filtre mémorisé inconnu est refusé', () => {
  expect(filtreValide(['laisse', 'mixte'])).toBe(true)
  expect(filtreValide(['toString'])).toBe(false)
})
