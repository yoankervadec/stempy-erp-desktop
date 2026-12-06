import { describe, expect, it } from 'vitest'
import type { LayoutTab, MetaResource, RecordLayout } from '../api/types'
import { documentResource, field } from '../test/fixtures'
import { recordModalSize } from './modalSize'

const history: LayoutTab = {
  name: 'history',
  label: 'History',
  custom: false,
  texts: {}
} as LayoutTab
const general = { name: 'general', label: 'General', columns: 2, fields: ['code', 'name'] }

function withLayout(layout: Partial<RecordLayout>): MetaResource {
  return {
    layout: {
      derived: false,
      sections: [general],
      collections: [],
      summary: [],
      tabs: [history],
      ...layout
    }
  } as unknown as MetaResource
}

describe('recordModalSize', () => {
  it('opens a one-section lookup table small', () => {
    expect(recordModalSize(withLayout({}))).toBe('small')
    expect(recordModalSize(withLayout({ tabs: [] }))).toBe('small')
  })

  it('opens a card with several sections large', () => {
    expect(
      recordModalSize(withLayout({ sections: [general, { ...general, name: 'pricing' }] }))
    ).toBe('large')
  })

  it('opens large what has FactBoxes, a summary or a custom tab', () => {
    const factbox = { name: 'sales', label: 'Sales', link: {} } as never
    expect(recordModalSize(withLayout({ factboxes: [factbox] }))).toBe('large')
    expect(recordModalSize(withLayout({ summary: ['total'] }))).toBe('large')
    const permissions = {
      name: 'permissions',
      label: 'Permissions',
      custom: true,
      texts: {}
    } as LayoutTab
    expect(recordModalSize(withLayout({ tabs: [history, permissions] }))).toBe('large')
  })

  it('opens a document, or a record with a child list, large', () => {
    expect(
      recordModalSize(documentResource([field('date', 'date')], [field('quantity', 'decimal')]))
    ).toBe('large')
  })
})
