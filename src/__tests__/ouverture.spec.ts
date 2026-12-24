import { expect, test } from 'vitest'
import { bilan, comparer, pourcent } from '../ouverture'
import { statutA, type Regle } from '../regles'

const de = (...r: Regle[]) => bilan((t) => statutA(r, t), 'annee')

test('une interdiction d’été réduit l’ouverture de l’année et ferme l’été', () => {
  const r: Regle[] = [{ statut: 'interdit', du: '06-15', au: '09-15' }, { statut: 'laisse' }]
  expect(de(...r).ouvert).toBeCloseTo(1 - 93 / 366)
  expect(bilan((t) => statutA(r, t), 'ete').ouvert).toBe(0)
})

test('le classement préfère l’ouverture totale, puis partielle, puis sans laisse', () => {
  const libre = de({ statut: 'autorise' })
  const laisse = de({ statut: 'laisse' })
  const partie = de({ statut: 'interdit', condition: 'zone surveillée' })
  const ferme = de({ statut: 'interdit' })
  expect([ferme, partie, laisse, libre].sort(comparer)).toEqual([libre, laisse, partie, ferme])
})

test('un seul jour de fermeture n’est pas arrondi à 100 %', () => {
  expect([1, 0.997, 0.002, 0].map(pourcent)).toEqual(['100 %', '99 %', '1 %', '0 %'])
})
