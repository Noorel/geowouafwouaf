import { describe, expect, it } from 'vitest'
import { statutA, statutCommun, statutPlage, type Commune, type Regle, endroits } from '../regles'
import { resumer } from '../affichage'

const ete: Regle[] = [
  { statut: 'laisse', du: '06-15', au: '09-15', de: '20:00', a: '09:00' },
  { statut: 'interdit', du: '06-15', au: '09-15' },
  { statut: 'autorise' },
]

describe('statutA', () => {
  it('respecte les bornes de période et de créneau, y compris autour de minuit', () => {
    expect(statutA(ete, { jour: '06-14', heure: '12:00' })).toBe('autorise')
    expect(statutA(ete, { jour: '06-15', heure: '08:59' })).toBe('laisse')
    expect(statutA(ete, { jour: '06-15', heure: '09:00' })).toBe('interdit')
    expect(statutA(ete, { jour: '09-15', heure: '20:00' })).toBe('laisse')
    expect(statutA(ete, { jour: '09-16', heure: '12:00' })).toBe('autorise')
  })

  it('gère une période à cheval sur le nouvel an', () => {
    const hiver: Regle[] = [{ statut: 'laisse', du: '10-01', au: '03-31' }]
    expect(statutA(hiver, { jour: '12-31', heure: '12:00' })).toBe('laisse')
    expect(statutA(hiver, { jour: '01-01', heure: '12:00' })).toBe('laisse')
    expect(statutA(hiver, { jour: '07-01', heure: '12:00' })).toBe('inconnu')
  })
})

describe('texte muet', () => {
  it('ne présente jamais un silence du texte comme une autorisation', () => {
    const t = { jour: '01-10', heure: '12:00' }
    expect(statutA([{ statut: 'autorise', implicite: true }], t)).toBe('implicite')
  })
})

describe('statutPlage', () => {
  const commune: Commune = {
    insee: '00000',
    nom: 'Test',
    fiabilite: 'verifie',
    verifieLe: '2026-12-24',
    regles: [{ statut: 'interdit' }],
    zones: [
      { nom: 'Nord', plages: ['n'], regles: [{ statut: 'autorise' }] },
      { nom: 'Accès 3', plages: ['c'], partielle: true, regles: [{ statut: 'laisse' }] },
    ],
    sources: [],
  }
  const t = { jour: '07-01', heure: '12:00' }

  it('fait primer la zone sur la commune et signale les portions', () => {
    expect(statutPlage(commune, 'n', t)).toBe('autorise')
    expect(statutPlage(commune, 'autre', t)).toBe('interdit')
    expect(statutPlage(commune, 'c', t)).toBe('variable')
    expect(statutPlage(undefined, 'n', t)).toBe('inconnu')
  })

  it('ne fait intervenir le département que si la commune ne dit rien', () => {
    const dep = { dep: '00', verifieLe: '', sources: [], regles: [{ statut: 'laisse' as const }] }
    expect(statutPlage(undefined, 'n', t, dep)).toBe('laisse')
    expect(statutPlage(commune, 'autre', t, dep)).toBe('interdit')
  })
})

describe('statutCommun', () => {
  it('ne donne une couleur unique que si toutes les plages concordent', () => {
    expect(statutCommun(['interdit', 'interdit'])).toBe('interdit')
    expect(statutCommun(['interdit', 'inconnu'])).toBe('variable')
    expect(statutCommun([])).toBe('inconnu')
  })
})

it('« variable » se détaille : la portion, puis le reste de la plage', () => {
  const zone = {
    nom: 'Zone de baignade (180 m)',
    plages: ['a'],
    partielle: true,
    regles: [{ statut: 'interdit', du: '07-01', au: '08-31' }, { statut: 'laisse' }],
  }
  const c = { regles: [{ statut: 'laisse' }], zones: [zone] } as unknown as Commune
  const ete = { jour: '07-15', heure: '14:00' }
  expect(endroits(c, 'a', ete)).toEqual([
    { zone, resultat: 'interdit', condition: undefined },
    { zone: undefined, resultat: 'laisse', condition: undefined },
  ])
  expect(resumer(endroits(c, 'a', ete))).toBe('Tenu en laisse, sauf une zone')
  expect(resumer(endroits(c, 'a', { jour: '12-24', heure: '14:00' }))).toBe('Tenu en laisse')

  const maree = [{ statut: 'interdit', condition: 'à marée haute' }]
  const d = { regles: maree, zones: [] } as unknown as Commune
  expect(resumer(endroits(d, 'a', ete))).toBe('Interdit sous condition')
})
