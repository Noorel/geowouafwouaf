import { expect, test } from 'vitest'
import { plusProches } from '../recherche'

test('les plus proches viennent d’abord, dans la limite demandée', () => {
  const lieux: [number, number][] = [[9, 9], [1, 0], [0, 3], [50, 50]] // prettier-ignore
  expect(plusProches(lieux, [0, 0], (l) => l, 2)).toEqual([[1, 0], [0, 3]]) // prettier-ignore
})
