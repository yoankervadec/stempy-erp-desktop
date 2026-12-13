import { describe, expect, it } from 'vitest'
import { sameValue } from './fieldRevert'

describe('sameValue', () => {
  it('counts every empty as the same', () => {
    expect(sameValue('', null)).toBe(true)
    expect(sameValue(undefined, '')).toBe(true)
  })
  it('compares lists and maps by content', () => {
    expect(sameValue([1, 2], [1, 2])).toBe(true)
    expect(sameValue({ a: '1.50' }, { a: '1.50' })).toBe(true)
    expect(sameValue({ a: '1.50' }, { a: '1.5' })).toBe(false)
  })
  it('tells a change', () => {
    expect(sameValue('a', 'b')).toBe(false)
    expect(sameValue(false, null)).toBe(false)
    expect(sameValue(0, '')).toBe(false)
  })
})
