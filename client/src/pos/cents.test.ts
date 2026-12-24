import { describe, expect, it } from 'vitest'
import {
  daysBetween,
  fromCents,
  isAmount,
  isQuantity,
  nextNotes,
  parseEntry,
  plain,
  scaled,
  step,
  toCents,
  toWire,
  unscaled
} from './cents'

describe('decimals as whole numbers', () => {
  it('reads and writes the server decimals', () => {
    expect(toCents('195.21')).toBe(19521)
    expect(toCents('-11.9500')).toBe(-1195)
    expect(toCents('0')).toBe(0)
    expect(toCents('12,5')).toBe(1250)
    expect(Object.is(toCents('-0.00'), 0)).toBe(true)
    expect(fromCents(5)).toBe('0.05')
    expect(fromCents(-1195)).toBe('-11.95')
    expect(scaled('1.2345', 4)).toBe(12345)
    expect(unscaled(12, 0)).toBe('12')
  })
  it('drops the zeros of a quantity only after its point', () => {
    expect(plain('2.0000')).toBe('2')
    expect(plain('1.5000')).toBe('1.5')
    expect(plain('100')).toBe('100')
  })
})

describe('what is typed', () => {
  it('takes a point or a comma', () => {
    expect(isAmount('12,50')).toBe(true)
    expect(isAmount('12.505')).toBe(false)
    expect(isAmount('-1')).toBe(false)
    expect(isQuantity('1.1234')).toBe(true)
    expect(toWire('12,5')).toBe('12.5')
    expect(toWire('.5')).toBe('0.5')
    expect(toWire('12.')).toBe('12')
    expect(toWire('')).toBeNull()
    expect(toWire('.')).toBeNull()
  })
  it('reads a quantity before a star', () => {
    expect(parseEntry('3*620004')).toEqual({ quantity: '3', code: '620004' })
    expect(parseEntry('1,5*PIPE')).toEqual({ quantity: '1.5', code: 'PIPE' })
    expect(parseEntry(' PR0001 ')).toEqual({ quantity: '1', code: 'PR0001' })
    expect(parseEntry('5*')).toEqual({ quantity: '5', code: '' })
  })
})

it('steps a quantity by one, never to nothing', () => {
  expect(step('2.0000', 1)).toBe('3')
  expect(step('1.5000', -1)).toBe('0.5')
  expect(step('1.0000', -1)).toBeNull()
})

it('offers the exact cash, then round notes', () => {
  expect(nextNotes(14520)).toEqual([14520, 15000, 16000, 20000])
  expect(nextNotes(2000)).toEqual([2000, 5000, 10000])
})

it('counts calendar days, over a clock change too', () => {
  expect(daysBetween('2026-12-23', '2026-12-25')).toBe(2)
  expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2)
})
