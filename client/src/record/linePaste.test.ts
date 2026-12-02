import { afterEach, describe, expect, it } from 'vitest'
import { field, osLanguage } from '../test/fixtures'
import { isCells, parseTsv, pastedNumber, pastedValue } from './linePaste'

afterEach(() => osLanguage('en-US'))

describe('parseTsv', () => {
  it('splits rows and cells', () => {
    expect(parseTsv('a\tb\nc\td\n')).toEqual([
      ['a', 'b'],
      ['c', 'd']
    ])
  })
  it('reads Excel quoting: doubled quotes, tabs and line breaks inside quotes', () => {
    expect(parseTsv('"say ""hi"""\t"two\nlines"\r\nx')).toEqual([['say "hi"', 'two\nlines'], ['x']])
  })
  it('keeps empty cells', () => {
    expect(parseTsv('a\t\tc')).toEqual([['a', '', 'c']])
  })
})

describe('isCells', () => {
  it('is false for one value, even with a trailing line break', () => {
    expect(isCells('42')).toBe(false)
    expect(isCells('42\n')).toBe(false)
  })
  it('is true for several cells or rows', () => {
    expect(isCells('a\tb')).toBe(true)
    expect(isCells('a\nb')).toBe(true)
  })
})

describe('pastedNumber', () => {
  it.each([
    ['65,50', '65.50'],
    ['65.50', '65.50'],
    ['1 234,56 $', '1234.56'],
    ['$1,234.56', '1234.56'],
    ['1,234,567', '1234567'],
    ['1.234,5', '1234.5'],
    ['(12.50)', '-12.50'],
    ['-3', '-3'],
    ['12%', '12'],
    [' 1 000,25', '1000.25']
  ])('reads %s as %s whatever the OS locale', (text, wire) => {
    for (const lang of ['en-CA', 'fr-CA']) {
      osLanguage(lang)
      expect(pastedNumber(text)).toBe(wire)
    }
  })
  it('leaves "1,234" to the OS locale: a thousands mark in English, a decimal one in French', () => {
    osLanguage('en-CA')
    expect(pastedNumber('1,234')).toBe('1234')
    osLanguage('fr-CA')
    expect(pastedNumber('1,234')).toBe('1.234')
  })
  it('is null for text', () => {
    expect(pastedNumber('abc')).toBeNull()
    expect(pastedNumber('')).toBeNull()
  })
})

describe('pastedValue', () => {
  it('turns numbers into what the input holds, keeps text it cannot read', () => {
    expect(pastedValue(field('q', 'decimal'), ' 2,5 ')).toBe('2.5')
    expect(pastedValue(field('q', 'decimal'), 'n/a')).toBe('n/a')
  })
  it('reads booleans in English and French', () => {
    const f = field('b', 'boolean')
    expect(pastedValue(f, 'Oui')).toBe(true)
    expect(pastedValue(f, 'false')).toBe(false)
    expect(pastedValue(f, 'maybe')).toBeNull()
  })
  it('matches an enum by value or label, accents and case ignored', () => {
    const f = field('s', 'enum', {
      values: [
        { value: 'DRAFT', label: 'Brouillon' },
        { value: 'POSTED', label: 'Validée' }
      ]
    })
    expect(pastedValue(f, 'draft')).toBe('DRAFT')
    expect(pastedValue(f, 'VALIDEE')).toBe('POSTED')
    expect(pastedValue(f, 'other')).toBe('other')
  })
  it('gives an empty cell the input empty value', () => {
    expect(pastedValue(field('t', 'string'), '  ')).toBe('')
  })
})
