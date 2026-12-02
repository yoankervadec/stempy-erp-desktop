import { afterEach, describe, expect, it } from 'vitest'
import type { Row } from '../api/types'
import { field, osLanguage } from '../test/fixtures'
import { copyCellOf, toHtml, toTsv, type CopyTable } from './clipboard'

afterEach(() => osLanguage('en-US'))

const money = field('total', 'decimal', { scale: 2, format: 'money', currencyField: 'currencyId' })
const row: Row = { total: '1234.5', currencyId: 1, _refs: { currencyId: { id: 1, title: 'CAD' } } }

describe('copyCellOf', () => {
  it('shows money as on screen, and gives spreadsheets the plain and exact number', () => {
    osLanguage('en-CA')
    const cell = copyCellOf(money, row.total, row, 'en')
    expect(cell.text).toBe('$1,234.50')
    expect(cell.plain).toBe('1234.50')
    expect(cell.number).toBe('1234.5')
  })
  it('writes the plain number with the OS decimal mark', () => {
    osLanguage('fr-CA')
    expect(copyCellOf(money, row.total, row, 'fr').plain).toBe('1234,50')
  })
  it('copies dates as YYYY-MM-DD for spreadsheets', () => {
    const cell = copyCellOf(field('d', 'date'), '2026-11-29', {}, 'en')
    expect(cell.plain).toBe('2026-11-29')
    expect(cell.text).toContain('2026')
  })
  it('copies an empty value as nothing', () => {
    expect(copyCellOf(money, null, row, 'en')).toEqual({ text: '' })
  })
})

const table: CopyTable = {
  columns: [
    { label: 'No.', align: 'left' },
    { label: 'Total', align: 'right' }
  ],
  rows: [
    [{ text: 'A<1>' }, { text: '$5.00', plain: '5.00', number: '5' }],
    [{ text: 'tab\there' }, { text: 'say "x"' }]
  ]
}

describe('toTsv', () => {
  it('has a header row, plain values, and Excel quoting', () => {
    expect(toTsv(table)).toBe('No.\tTotal\nA<1>\t5.00\n"tab\there"\t"say ""x"""')
  })
})

describe('toHtml', () => {
  const html = toHtml(table)
  it('escapes text', () => {
    expect(html).toContain('A&lt;1&gt;')
    expect(html).toContain('say &quot;x&quot;')
  })
  it('keeps numbers exact for Excel and aligns them', () => {
    expect(html).toContain('x:num="5"')
    expect(html).toMatch(/text-align:right;" x:num="5">\$5\.00</)
  })
  it('uses inline styles only (mail clients drop <style>)', () => {
    expect(html).not.toContain('<style')
    expect(html.startsWith('<table style=')).toBe(true)
  })
})
