import { expect, it } from 'vitest'
import { bornes, creneaux, saisons } from '../horaires'
import { statutA, type Regle } from '../regles'

const regles: Regle[] = [
  { statut: 'interdit', du: '06-13', au: '09-13', de: '10:15', a: '19:00' },
  { statut: 'laisse' },
]
const calcul = (r: Regle[]) => saisons((t) => statutA(r, t), bornes(r))

it('découpe l’année en saisons, l’hiver restant d’un seul tenant', () => {
  const [hiver, ete, ...reste] = calcul(regles)
  expect(reste).toEqual([])
  expect(hiver).toMatchObject({ du: '09-14', au: '06-12', tranches: [{ resultat: 'laisse' }] })
  expect(ete).toMatchObject({ du: '06-13', au: '09-13' })
  expect(ete!.tranches).toEqual([
    { de: '00:00', a: '10:15', resultat: 'laisse' },
    { de: '10:15', a: '19:00', resultat: 'interdit' },
    { de: '19:00', a: '24:00', resultat: 'laisse' },
  ])
  expect(creneaux(ete!.tranches)).toEqual([
    { resultat: 'laisse', plages: [['19:00', '10:15']] },
    { resultat: 'interdit', plages: [['10:15', '19:00']] },
  ])
})

it('reconnaît une règle valable toute l’année', () => {
  expect(calcul([{ statut: 'interdit' }])).toMatchObject([{ annuelle: true }])
})
