import { describe, expect, it } from 'vitest'
import type { LayoutSection } from '../api/types'
import { isSectionState, NO_SECTION_STATE, sectionParts, toggled } from './sections'

const section: LayoutSection = {
  name: 'general',
  label: 'General',
  columns: 2,
  fields: ['customer', 'date', 'reference', 'rate', 'status'],
  promoted: ['customer', 'status', 'gone'],
  additional: ['reference', 'rate']
}

describe('sectionParts', () => {
  it('puts additional fields behind "Show more", in the section order', () => {
    expect(sectionParts(section)).toEqual({
      standard: ['customer', 'date', 'status'],
      additional: ['reference', 'rate'],
      promoted: ['customer', 'status']
    })
  })

  it('shows every field when nothing is marked (an older server)', () => {
    const plain = { ...section, promoted: undefined, additional: undefined }
    expect(sectionParts(plain)).toEqual({ standard: section.fields, additional: [], promoted: [] })
  })
})

describe('section state', () => {
  it('turns one flag over and back', () => {
    const once = toggled(NO_SECTION_STATE, 'collapsed', 'general')
    expect(once).toEqual({ collapsed: ['general'], more: [] })
    expect(toggled(once, 'collapsed', 'general')).toEqual(NO_SECTION_STATE)
  })

  it('refuses a stored value of another shape', () => {
    expect(isSectionState({ collapsed: [], more: ['a'] })).toBe(true)
    expect(isSectionState({ collapsed: 'a', more: [] })).toBe(false)
    expect(isSectionState(null)).toBe(false)
  })
})
