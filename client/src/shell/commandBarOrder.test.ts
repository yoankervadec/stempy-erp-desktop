import { describe, expect, it } from 'vitest'
import { orderSections } from './commandBarOrder'

const ids = (s: { id: string }[]): string[] => s.map((x) => x.id)
const sections = [
  { id: 'recent' as const },
  { id: 'thisPage' as const },
  { id: 'goTo' as const },
  { id: 'app' as const }
]

describe('orderSections', () => {
  it('keeps the recent pages first while nothing is typed', () => {
    expect(ids(orderSections(sections, false))).toEqual(['recent', 'thisPage', 'goTo', 'app'])
  })

  it('puts the pages before the recent ones once something is typed', () => {
    expect(ids(orderSections(sections, true))).toEqual(['thisPage', 'goTo', 'recent', 'app'])
  })
})
