import { expect, test } from 'vitest'
import { permis } from '../../scripts/robots'

test('robots.txt : jokers, groupe « * » seul, règle la plus longue', () => {
  const t = 'User-agent: autre\nDisallow: /\n\nUser-agent: *\nDisallow: /*.pdf$\nDisallow: /prive # x\nAllow: /prive/ouvert\n' // prettier-ignore
  expect(permis(t, 'https://a.fr/arrete')).toBe(true)
  expect(permis(t, 'https://a.fr/x/arrete.pdf')).toBe(false)
  expect(permis(t, 'https://a.fr/prive/1')).toBe(false)
  expect(permis(t, 'https://a.fr/prive/ouvert/1')).toBe(true)
  expect(
    permis('User-agent: *\nAllow: /\n\nUser-agent: ClaudeBot\nDisallow: /', 'https://a.fr/x'),
  ).toBe(false)
  expect(permis('User-agent: * Disallow: /', 'https://a.fr/x')).toBe(false)
  expect(permis('', 'https://a.fr/')).toBe(true)
  expect(permis('User-agent: *\nDisallow:', 'https://a.fr/')).toBe(true)
})
