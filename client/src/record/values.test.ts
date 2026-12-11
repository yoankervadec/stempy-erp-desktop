import { describe, expect, it } from 'vitest'
import { documentResource, field, newRow, storedRow } from '../test/fixtures'
import {
  createBody,
  formPath,
  isEmptyLine,
  isShown,
  patchBody,
  toFormValues,
  toInput,
  toWire,
  trimDecimal
} from './values'

const qty = field('quantity', 'decimal', { scale: 4 })
const product = field('productId', 'reference', { ref: 'product' })
const amount = field('lineAmount', 'decimal', { writable: { create: false, update: false } })
const customer = field('customerId', 'reference', { ref: 'customer', required: true })
const note = field('note', 'string')
const doc = documentResource([customer, note], [product, qty, amount])
const lines = doc.layout.collections[0]

describe('toInput / toWire', () => {
  it('keeps decimals as strings and accepts a comma', () => {
    expect(toInput(qty, '2.5000')).toBe('2.5000')
    expect(toWire(qty, '2,5')).toBe('2.5')
  })
  it('drops zeros past the scale, never other digits', () => {
    // Percentages are stored with 6 decimals and shown at their field's scale.
    expect(toInput(field('discountPercent', 'decimal', { scale: 2 }), '15.000000')).toBe('15.00')
    expect(trimDecimal('15.250000', 2)).toBe('15.25')
    expect(trimDecimal('15.123400', 2)).toBe('15.1234')
    expect(trimDecimal('-3.000', 0)).toBe('-3')
    expect(trimDecimal('7', 2)).toBe('7')
    expect(trimDecimal('15.000000', undefined)).toBe('15.000000')
  })
  it('turns empty text into null', () => {
    expect(toWire(note, '')).toBeNull()
    expect(toWire(qty, '  ')).toBeNull()
  })
  it('sends integers as numbers, and odd text as typed (the server reports it)', () => {
    const n = field('n', 'integer')
    expect(toWire(n, '42')).toBe(42)
    expect(toWire(n, '4x')).toBe('4x')
  })
  it('never shifts a date', () => {
    const d = field('d', 'date')
    expect(toWire(d, toInput(d, '2026-01-01'))).toBe('2026-01-01')
  })
  it('edits json as text, and sends what is not JSON as typed', () => {
    const j = field('parameters', 'json')
    expect(toInput(j, { retention: 'P10Y' })).toBe('{\n  "retention": "P10Y"\n}')
    expect(toInput(j, null)).toBe('')
    expect(toWire(j, ' {"a": 1} ')).toEqual({ a: 1 })
    expect(toWire(j, '')).toBeNull()
    expect(toWire(j, '{a')).toBe('{a')
  })
})

describe('createBody', () => {
  it('sends filled writable fields and new lines whole, never computed ones', () => {
    const values = toFormValues(doc, newRow())
    values.customerId = 4
    values.lines = [
      { _key: 'a', productId: 9, quantity: '10', lineAmount: '99.00' },
      { _key: 'b', productId: null, quantity: '', lineAmount: '' }
    ]
    expect(createBody(doc, newRow(), values)).toEqual({
      customerId: 4,
      lines: [{ productId: 9, quantity: '10' }]
    })
  })
})

describe('patchBody', () => {
  const stored = storedRow({
    id: 1,
    version: 3,
    customerId: 4,
    note: null,
    lines: [
      { id: 31, productId: 9, quantity: '1.0000', lineAmount: '2.00' },
      { id: 32, productId: 8, quantity: '2.0000', lineAmount: '4.00' }
    ]
  })

  it('sends the version and only the changed header fields', () => {
    const values = toFormValues(doc, stored)
    values.note = 'hello'
    const p = patchBody(doc, stored, values)
    expect(p.changed).toBe(true)
    expect(p.body).toEqual({ version: 3, note: 'hello' })
  })

  it('sends every line by id when one changes, with only its changed columns', () => {
    const values = toFormValues(doc, stored)
    ;(values.lines as { quantity: string }[])[1].quantity = '5'
    expect(patchBody(doc, stored, values).body).toEqual({
      version: 3,
      lines: [{ id: 31 }, { id: 32, quantity: '5' }]
    })
  })

  it('leaves a removed line out, which removes it', () => {
    const values = toFormValues(doc, stored)
    values.lines = (values.lines as unknown[]).slice(1)
    expect(patchBody(doc, stored, values).body).toEqual({ version: 3, lines: [{ id: 32 }] })
  })

  it('is unchanged when only an empty line was added at the end', () => {
    const values = toFormValues(doc, stored)
    values.lines = [
      ...(values.lines as object[]),
      { _key: 'x', productId: null, quantity: '', lineAmount: '' }
    ]
    expect(patchBody(doc, stored, values).changed).toBe(false)
  })

  it('compares decimals by value: zeros past the scale are no change', () => {
    // Stored with more decimals than the field shows (percentages: 6, shown at 2).
    const wide = storedRow({
      id: 1,
      version: 3,
      customerId: 4,
      note: null,
      lines: [{ id: 31, productId: 9, quantity: '1.500000', lineAmount: '2.00' }]
    })
    const values = toFormValues(doc, wide)
    expect((values.lines as { quantity: string }[])[0].quantity).toBe('1.5000')
    expect(patchBody(doc, wide, values).changed).toBe(false)
    ;(values.lines as { quantity: string }[])[0].quantity = '01.50'
    expect(patchBody(doc, wide, values).changed).toBe(false)
    ;(values.lines as { quantity: string }[])[0].quantity = '1.51'
    expect(patchBody(doc, wide, values).body).toEqual({
      version: 3,
      lines: [{ id: 31, quantity: '1.51' }]
    })
  })
})

describe('isEmptyLine', () => {
  it('is true only for a new line with nothing typed', () => {
    expect(isEmptyLine(lines, { _key: 'a', productId: null, quantity: '' })).toBe(true)
    expect(isEmptyLine(lines, { _key: 'a', productId: null, quantity: '1' })).toBe(false)
    expect(isEmptyLine(lines, { _key: 'a', id: 5, productId: null, quantity: '' })).toBe(false)
  })
})

describe('formPath', () => {
  it('turns the server path into the form path', () => {
    expect(formPath('lines[2].quantity')).toBe('lines.2.quantity')
  })
})

describe('visibleWhen', () => {
  const kind = field('scheduleType', 'enum', {
    values: [
      { value: 'CRON', label: 'Cron' },
      { value: 'INTERVAL', label: 'Interval' }
    ]
  })
  const cron = field('cronExpression', 'string', {
    visibleWhen: { field: 'scheduleType', values: ['CRON'] }
  })
  const every = field('interval', 'string', {
    visibleWhen: { field: 'scheduleType', values: ['INTERVAL'] }
  })
  const base = documentResource([kind, cron, every], [])
  const schedule = { ...base, layout: { ...base.layout, collections: [] } }
  const stored = storedRow({
    version: 3,
    scheduleType: 'CRON',
    cronExpression: '0 4 * * *',
    interval: null
  })

  it('shows a field only while its condition holds', () => {
    expect(isShown(schedule, cron, { scheduleType: 'CRON' })).toBe(true)
    expect(isShown(schedule, cron, { scheduleType: 'INTERVAL' })).toBe(false)
    expect(isShown(schedule, cron, { scheduleType: null })).toBe(false)
    expect(isShown(schedule, kind, {})).toBe(true)
  })

  it('leaves the hidden field out of an update: the server clears it', () => {
    const values = {
      ...toFormValues(schedule, stored),
      scheduleType: 'INTERVAL',
      interval: 'PT15M'
    }
    expect(patchBody(schedule, stored, values).body).toEqual({
      version: 3,
      scheduleType: 'INTERVAL',
      interval: 'PT15M'
    })
  })

  it('leaves the hidden field out of a create', () => {
    const values = { scheduleType: 'INTERVAL', interval: 'PT1H', cronExpression: '0 4 * * *' }
    expect(createBody(schedule, newRow(), values)).toEqual({
      scheduleType: 'INTERVAL',
      interval: 'PT1H'
    })
  })
})
