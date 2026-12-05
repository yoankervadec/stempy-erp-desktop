import { describe, expect, it } from 'vitest'
import { batches, parseSkippedIds } from './bulk'

describe('batches', () => {
  it('splits ids into runs of at most max, in order', () => {
    expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(batches([1, 2], 200)).toEqual([[1, 2]])
    expect(batches([], 30)).toEqual([])
  })
})

describe('parseSkippedIds', () => {
  it('reads the ids a bulk print left out, and why', () => {
    expect(parseSkippedIds('13:NOT_FOUND, 14:NOT_FOUND')).toEqual([
      { id: 13, code: 'NOT_FOUND' },
      { id: 14, code: 'NOT_FOUND' }
    ])
    expect(parseSkippedIds(undefined)).toEqual([])
    expect(parseSkippedIds('junk, 7:GONE')).toEqual([{ id: 7, code: 'GONE' }])
  })
})
