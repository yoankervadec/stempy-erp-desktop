import { describe, expect, it } from 'vitest'
import { frontTitle } from './windowTitle'

describe('frontTitle', () => {
  it('is the last modal, over the page, whatever the order they named themselves', () => {
    expect(
      frontTitle([
        { id: 1, level: 'modal', title: 'Product PR0001' },
        { id: 2, level: 'page', title: 'Products' },
        { id: 3, level: 'modal', title: 'Product category HW' }
      ])
    ).toBe('Product category HW')
  })

  it('skips claims without a title, and falls back to the page', () => {
    expect(
      frontTitle([
        { id: 1, level: 'page', title: 'Products' },
        { id: 2, level: 'modal', title: null }
      ])
    ).toBe('Products')
    expect(frontTitle([])).toBeNull()
  })
})
