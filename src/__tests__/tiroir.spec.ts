import { expect, test } from 'vitest'
import { accrocher } from '../tiroir'

const h = { bas: 80, mi: 380, haut: 700 }

test('le panneau s’arrête au cran le plus proche', () => {
  expect(accrocher('mi', -250, h)).toBe('bas')
  expect(accrocher('mi', 200, h)).toBe('haut')
  expect(accrocher('bas', 600, h)).toBe('haut')
})
test('un geste court mais net change de cran, un tremblement non', () => {
  expect(accrocher('mi', -60, h)).toBe('bas')
  expect(accrocher('bas', 60, h)).toBe('mi')
  expect(accrocher('mi', 10, h)).toBe('mi')
})
test('aux extrêmes, le panneau reste où il est', () => {
  expect(accrocher('bas', -60, h)).toBe('bas')
  expect(accrocher('haut', 60, h)).toBe('haut')
})
