import { describe, expect, it } from 'vitest'
import { openFallbackOf } from './openFallback'

describe('openFallbackOf', () => {
  it('shows the id', () => {
    expect(openFallbackOf(42)).toBe('#42')
    expect(openFallbackOf('7')).toBe('#7')
  })
  it('gives nothing without an id', () => {
    expect(openFallbackOf(null)).toBeUndefined()
    expect(openFallbackOf(undefined)).toBeUndefined()
    expect(openFallbackOf('')).toBeUndefined()
  })
})
