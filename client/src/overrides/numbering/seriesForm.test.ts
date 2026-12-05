import { describe, expect, it } from 'vitest'
import { paramsText, withTypeDefaults } from './seriesForm'

const invoices = {
  key: 'sales.invoice',
  description: 'Sales invoices',
  parameters: [],
  gaplessRequired: true,
  defaultSeries: { code: 'INV', pattern: 'INV-{SEQ:6}', mode: 'GAPLESS' }
}

describe('withTypeDefaults', () => {
  it("fills a new series' empty pattern and numbering, never its code", () => {
    expect(withTypeDefaults({ code: '', pattern: '', mode: null }, invoices)).toEqual({
      code: '',
      pattern: 'INV-{SEQ:6}',
      mode: 'GAPLESS'
    })
  })

  it('keeps what was typed', () => {
    const typed = { pattern: 'WEB-{SEQ:6}', mode: 'GAPS_ALLOWED' }
    expect(withTypeDefaults(typed, invoices)).toEqual(typed)
    expect(withTypeDefaults(typed, undefined)).toEqual(typed)
  })
})

describe('paramsText', () => {
  it('reads a counter by its values, empty without any', () => {
    expect(paramsText({ STORE_NO: '012', TERMINAL_NO: '03' })).toBe('STORE_NO=012, TERMINAL_NO=03')
    expect(paramsText({})).toBe('')
  })
})
