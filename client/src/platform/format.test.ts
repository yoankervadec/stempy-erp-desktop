import { describe, expect, it } from 'vitest'
import { field } from '../test/fixtures'
import { formatCount, formatDate, formatValue } from './format'

describe('formatDate', () => {
  it('shows the calendar day as sent, whatever the time zone', () => {
    expect(formatDate('2026-01-01', 'en')).toMatch(/Jan 1, 2026/)
    expect(formatDate('2026-12-31', 'en')).toMatch(/Dec 31, 2026/)
  })
})

describe('formatValue', () => {
  it('formats a decimal string exactly (no float rounding)', () => {
    const f = field('x', 'decimal', { scale: 2 })
    expect(formatValue(f, '0.1', {}, 'en')).toBe('0.10')
    expect(formatValue(f, '12345678901234.25', {}, 'en')).toBe('12,345,678,901,234.25')
  })
  it('shows at least the scale, never fewer than the significant decimals', () => {
    // A tax rate stored as 9.975000 under a scale of 2: 9.975 %, not 9.98 %.
    const rate = field('rate', 'decimal', { scale: 2, format: 'percent' })
    expect(formatValue(rate, '9.975000', {}, 'en')).toBe('9.975%')
    expect(formatValue(rate, '15.000000', {}, 'en')).toBe('15.00%')
    expect(formatValue(field('x', 'decimal', { scale: 2 }), '0.105', {}, 'en')).toBe('0.105')
  })
  it('shows money in the currency the row names, with French separators', () => {
    const f = field('t', 'decimal', { scale: 2, format: 'money', currencyField: 'currencyId' })
    const row = { currencyId: 1, _refs: { currencyId: { id: 1, title: 'CAD' } } }
    expect(formatValue(f, '1234.5', row, 'fr')).toMatch(/^1\s234,50\s\$$/)
  })
  it('shows money in a currency code given directly (a report)', () => {
    const f = field('t', 'decimal', { scale: 2, format: 'money' })
    expect(formatValue({ ...f, currency: 'CAD' }, '-12.5', undefined, 'en')).toBe('-$12.50')
    expect(formatValue({ ...f, currency: 'nope' }, '12.5', undefined, 'en')).toBe('12.50')
  })
  it('names references and enums, and says yes / no in the language', () => {
    expect(
      formatValue(field('c', 'reference'), 4, { _refs: { c: { id: 4, title: 'CA000001' } } }, 'en')
    ).toBe('CA000001')
    expect(
      formatValue(field('s', 'enum', { values: [{ value: 'D', label: 'Draft' }] }), 'D', {}, 'en')
    ).toBe('Draft')
    expect(formatValue(field('b', 'boolean'), true, {}, 'fr')).toBe('Oui')
  })
  it('shows nothing for an empty value', () => {
    expect(formatValue(field('x', 'string'), null, {}, 'en')).toBe('')
  })
})

describe('formatCount', () => {
  it('groups digits in the language, and marks a count that stopped short', () => {
    expect(formatCount({ count: 214, more: false }, 'en')).toBe('214')
    expect(formatCount({ count: 10000, more: true }, 'en')).toBe('10,000+')
    expect(formatCount({ count: 10000, more: true }, 'fr').replace(/\s/g, ' ')).toBe('10 000+')
  })
})
