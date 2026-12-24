import { nextTick } from 'vue'
import { beforeEach, expect, test, vi } from 'vitest'
import { memoire } from '../memoire'
import { avecJour, dateValide, decaler, enToutesLettres, maintenant, momentValide, pleinEte } from '../moment' // prettier-ignore

beforeEach(() => {
  const m = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  })
})

test('le moment présent est arrondi à la demi-heure passée', () => {
  expect(maintenant(new Date(2026, 6, 5, 9, 47))).toEqual({ date: '2026-07-05', minutes: 570 })
})

test('le plein été est toujours à venir', () => {
  expect(pleinEte('2026-07-15').date).toBe('2026-07-15')
  expect(pleinEte('2026-12-24').date).toBe('2027-07-15')
})

test('le jour se décale et se remplace, 29 février compris', () => {
  expect(decaler('2026-12-31', 1)).toBe('2027-01-01')
  expect(decaler('2028-03-01', -1)).toBe('2028-02-29')
  expect(avecJour('2028-05-04', '02-29')).toBe('2028-02-29')
  expect(avecJour('2026-05-04', '02-29')).toBe('2026-03-01')
  expect(enToutesLettres('2026-07-15')).toBe('mercredi 15 juillet')
  expect(enToutesLettres('2026-07-15', 'short')).toBe('mer. 15 juil.')
})

test('les dates impossibles sont refusées', () => {
  expect(['2026-02-30', '0002-07-15', '', null].map(dateValide)).toEqual(Array(4).fill(false))
  expect(momentValide({ date: '2026-07-15', minutes: 845 })).toBe(false)
})

test('un réglage survit au rechargement, un contenu abîmé est ignoré', async () => {
  const defaut = { date: '2026-01-01', minutes: 0 }
  memoire('moment', defaut, momentValide).value = { date: '2026-07-15', minutes: 840 }
  await nextTick()
  expect(memoire('moment', defaut, momentValide).value.date).toBe('2026-07-15')
  localStorage.setItem('geowouafwouaf.moment', '{cassé')
  expect(memoire('moment', defaut, momentValide).value).toEqual(defaut)
})
