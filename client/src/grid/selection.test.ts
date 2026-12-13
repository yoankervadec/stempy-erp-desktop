import { describe, expect, it } from 'vitest'
import { selectionHolds } from './selection'

describe('selectionHolds', () => {
  it('holds on the same rows', () => {
    expect(selectionHolds(['1', '2'], ['1', '2'])).toBe(true)
  })

  it('holds when rows are appended', () => {
    expect(selectionHolds(['1', '2'], ['1', '2', '3', '4'])).toBe(true)
  })

  it('drops on other rows, another order or fewer rows', () => {
    expect(selectionHolds(['1', '2'], ['3', '4'])).toBe(false)
    expect(selectionHolds(['1', '2'], ['2', '1'])).toBe(false)
    expect(selectionHolds(['1', '2'], ['1'])).toBe(false)
  })
})
