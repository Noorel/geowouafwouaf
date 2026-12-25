import { describe, expect, it } from 'vitest'
import { creneauEte, direCommerces, direPartie, partiesEte } from '../ete'
import type { Commune, Regle, Zone } from '../regles'

const SOIR: Regle[] = [
  { statut: 'laisse', du: '06-15', au: '09-15', de: '19:00', a: '10:00' },
  { statut: 'interdit', du: '06-15', au: '09-15' },
  { statut: 'autorise' },
]
const commune = (regles: Regle[], zones: Partial<Zone>[]) =>
  ({ regles, zones: zones.map((z) => ({ plages: ['p'], ...z })) }) as Commune

describe('heures d’été', () => {
  it('dit le soir, le matin et la journée entière', () => {
    expect(direPartie({ creneau: creneauEte(SOIR)! })).toBe('Avant 10 h et après 19 h')
    expect(direPartie({ creneau: creneauEte([{ statut: 'laisse' }])!, sauf: true })).toBe(
      'Toute la journée, sauf une zone interdite',
    )
  })
  it('refuse une ouverture trop tardive, sous condition, muette ou fermée une partie de l’été', () => {
    expect(creneauEte([{ statut: 'interdit', de: '08:00', a: '21:00' }, { statut: 'laisse' }])).toBeNull() // prettier-ignore
    expect(creneauEte([{ statut: 'laisse', condition: 'hors baignade' }])).toBeNull()
    expect(creneauEte([{ statut: 'autorise', implicite: true }])).toBeNull()
    expect(creneauEte([{ statut: 'interdit', du: '08-15', au: '08-15' }, { statut: 'laisse' }])).toBeNull() // prettier-ignore
  })
})

describe('parties ouvertes', () => {
  const ferme: Regle[] = [{ statut: 'interdit' }]
  const entre: Zone['entre'] = [
    [0, 0],
    [0, 1],
  ]
  it('écarte la plage si une zone non située suit une autre règle le soir', () => {
    expect(partiesEte(commune(SOIR, [{ partielle: true, regles: ferme }]), 'p')).toEqual([])
    expect(partiesEte(commune(ferme, [{ partielle: true, regles: SOIR }]), 'p')).toEqual([])
    expect(partiesEte(commune(SOIR, [{ partielle: true, regles: SOIR }]), 'p')).toHaveLength(1)
  })
  it('prend les heures les plus strictes si une zone non située ouvre plus tard', () => {
    const [p] = partiesEte(
      commune([{ statut: 'laisse' }], [{ partielle: true, regles: SOIR }]),
      'p',
    )
    expect(p!.creneau).toEqual({ des: '19:00', matin: '10:00' })
  })
  it('garde la seule zone située qui ouvre', () => {
    const zone = { nom: 'Nord', partielle: true, entre, regles: SOIR }
    expect(partiesEte(commune(ferme, [zone]), 'p').map((p) => p.zone?.nom)).toEqual(['Nord'])
  })
})

it('ne cite que les commerces proches', () => {
  const [boulangerie, glacier] = [{ osm: 'node/1', m: 140 }, { osm: 'node/2', m: 90 }] // prettier-ignore
  expect(direCommerces({ id: 'p', boulangerie, glacier })).toBe('Boulangerie à 140 m, glacier à 90 m') // prettier-ignore
  expect(direCommerces({ id: 'p', glacier })).toBe('Glacier à 90 m')
})
