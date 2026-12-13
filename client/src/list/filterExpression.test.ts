import { describe, expect, it } from 'vitest'
import type { FilterNode, MetaField, MetaResource, OperatorName } from '../api/types'
import { field, osLanguage } from '../test/fixtures'
import {
  compileExpression,
  dateBounds,
  FilterError,
  localToday,
  parseExpression,
  resolvePlan,
  type FilterContext,
  type Plan
} from './filterExpression'
import { toExpression, toPlan, type AppliedFilter } from './filters'

const ALL: OperatorName[] = [
  'equals',
  'notEquals',
  'greaterThan',
  'greaterThanOrEquals',
  'lessThan',
  'lessThanOrEquals',
  'in',
  'contains',
  'startsWith',
  'isNull'
]
const COMPARE: OperatorName[] = ALL.filter((o) => o !== 'contains' && o !== 'startsWith')

const code = field('code', 'string', { operators: ALL })
const qty = field('qty', 'integer', { operators: COMPARE })
const amount = field('amount', 'decimal', { operators: COMPARE })
const day = field('day', 'date', { operators: COMPARE })
const at = field('at', 'timestamp', { operators: COMPARE })
const enabled = field('enabled', 'boolean', { operators: ['equals', 'notEquals', 'isNull'] })
const status = field('status', 'enum', {
  operators: ['equals', 'notEquals', 'in', 'isNull'],
  values: [
    { value: 'OPEN', label: 'Ouverte' },
    { value: 'PAID', label: 'Payée' },
    { value: 'VOID', label: 'Annulée' }
  ]
})
const customerId = field('customerId', 'reference', {
  operators: ['equals', 'notEquals', 'in', 'isNull'],
  ref: 'customer'
})
const customer = {
  key: 'customer',
  idField: 'id',
  title: 'customerNo',
  fields: [field('customerNo', 'string', { operators: ALL })]
} as unknown as MetaResource

const ctx: FilterContext = { today: '2026-12-03', resources: [customer] }
const compile = (f: MetaField, text: string): Plan | null => compileExpression(f, text, ctx)
const errorKey = (f: MetaField, text: string): string => {
  try {
    compile(f, text)
  } catch (e) {
    if (e instanceof FilterError) return e.key
    throw e
  }
  return 'none'
}

describe('parseExpression', () => {
  it('reads or, and, grouping, ranges and comparisons', () => {
    expect(parseExpression('a|b&c')).toEqual({
      kind: 'or',
      items: [
        { kind: 'value', op: '=', value: [{ text: 'a', quoted: false }] },
        {
          kind: 'and',
          items: [
            { kind: 'value', op: '=', value: [{ text: 'b', quoted: false }] },
            { kind: 'value', op: '=', value: [{ text: 'c', quoted: false }] }
          ]
        }
      ]
    })
    expect(parseExpression('..5')).toEqual({
      kind: 'range',
      from: null,
      to: [{ text: '5', quoted: false }]
    })
    expect(parseExpression(' >= 10 ')).toEqual({
      kind: 'value',
      op: '>=',
      value: [{ text: '10', quoted: false }]
    })
  })

  it('takes quoted text as typed, with doubled quotes', () => {
    expect(parseExpression("'a|b'")).toEqual({
      kind: 'value',
      op: '=',
      value: [{ text: 'a|b', quoted: true }]
    })
    expect(parseExpression("'O''Brien'")).toEqual({
      kind: 'value',
      op: '=',
      value: [{ text: "O'Brien", quoted: true }]
    })
  })

  it('keeps spaces inside a value, not around it', () => {
    expect(parseExpression(' John Smith | Ann ')).toEqual({
      kind: 'or',
      items: [
        { kind: 'value', op: '=', value: [{ text: 'John Smith', quoted: false }] },
        { kind: 'value', op: '=', value: [{ text: 'Ann', quoted: false }] }
      ]
    })
  })

  it('is blank for blank text, and refuses what it cannot read', () => {
    expect(parseExpression('  ')).toBeNull()
    for (const bad of ['a|', '|a', '(a', 'a)', "'open", '>', '..', '>1..2', 'a||b']) {
      expect(() => parseExpression(bad), bad).toThrow(FilterError)
    }
  })
})

describe('dateBounds', () => {
  const today = '2026-12-03'
  it('reads today and days, weeks, months and years from it', () => {
    expect(dateBounds('t', today)).toEqual([today, today])
    expect(dateBounds('T-7', today)).toEqual(['2026-11-26', '2026-11-26'])
    expect(dateBounds('t+1w', today)).toEqual(['2026-12-10', '2026-12-10'])
    expect(dateBounds('t+1s', today)).toEqual(['2026-12-10', '2026-12-10'])
    expect(dateBounds('t-1m', today)).toEqual(['2026-11-03', '2026-11-03'])
    expect(dateBounds('t+1y', today)).toEqual(['2027-12-03', '2027-12-03'])
    expect(dateBounds('t-1a', today)).toEqual(['2025-12-03', '2025-12-03'])
  })

  it('keeps a month end when the target month is shorter', () => {
    expect(dateBounds('t+3m', '2026-11-30')).toEqual(['2027-02-28', '2027-02-28'])
  })

  it("reads this week (the region's: Sunday to Saturday in Canada), month and year", () => {
    expect(dateBounds('cw', today)).toEqual(['2026-11-29', '2026-12-05'])
    expect(dateBounds('cm', today)).toEqual(['2026-12-01', '2026-12-31'])
    expect(dateBounds('mc', '2028-02-10')).toEqual(['2028-02-01', '2028-02-29'])
    expect(dateBounds('cy', today)).toEqual(['2026-01-01', '2026-12-31'])
  })

  it('reads full and partial dates', () => {
    expect(dateBounds('2026-1-5', today)).toEqual(['2026-01-05', '2026-01-05'])
    expect(dateBounds('2026-02', today)).toEqual(['2026-02-01', '2026-02-28'])
    expect(dateBounds('2025', today)).toEqual(['2025-01-01', '2025-12-31'])
    expect(dateBounds('12-24', today)).toEqual(['2026-12-24', '2026-12-24'])
    expect(dateBounds('15', today)).toEqual(['2026-12-15', '2026-12-15'])
  })

  it('refuses what is not a date', () => {
    for (const bad of ['2026-02-30', '13-01', '32', 'tomorrow', 'x']) {
      expect(dateBounds(bad, today), bad).toBeNull()
    }
  })

  it('takes today from the local clock, not UTC', () => {
    expect(localToday(new Date(2026, 11, 3, 23, 30))).toBe('2026-12-03')
  })
})

describe('compileExpression', () => {
  it('turns text into the server conditions', () => {
    expect(compile(code, 'C001')).toEqual({ field: 'code', op: 'equals', value: 'C001' })
    expect(compile(code, '<>C001')).toEqual({ field: 'code', op: 'notEquals', value: 'C001' })
    expect(compile(code, '*bolt*')).toEqual({ field: 'code', op: 'contains', value: 'bolt' })
    expect(compile(code, 'bo*')).toEqual({ field: 'code', op: 'startsWith', value: 'bo' })
    expect(compile(code, '<>*bolt*')).toEqual({
      not: { field: 'code', op: 'contains', value: 'bolt' }
    })
    expect(compile(code, "''")).toEqual({ field: 'code', op: 'isNull', value: true })
    expect(compile(code, "<>''")).toEqual({ field: 'code', op: 'isNull', value: false })
    expect(compile(code, '@abc*')).toEqual({ field: 'code', op: 'startsWith', value: 'abc' })
    expect(compile(code, '   ')).toBeNull()
  })

  it('makes one "in" of several values', () => {
    expect(compile(qty, '1|2|3')).toEqual({ field: 'qty', op: 'in', value: [1, 2, 3] })
    expect(compile(code, 'A|*b*')).toEqual({
      or: [
        { field: 'code', op: 'equals', value: 'A' },
        { field: 'code', op: 'contains', value: 'b' }
      ]
    })
  })

  it('reads ranges, comparisons, and and grouping', () => {
    expect(compile(qty, '10..20')).toEqual({
      and: [
        { field: 'qty', op: 'greaterThanOrEquals', value: 10 },
        { field: 'qty', op: 'lessThanOrEquals', value: 20 }
      ]
    })
    expect(compile(qty, '..20')).toEqual({ field: 'qty', op: 'lessThanOrEquals', value: 20 })
    expect(compile(qty, '>5')).toEqual({ field: 'qty', op: 'greaterThan', value: 5 })
    expect(compile(qty, '(1|2)&<>2')).toEqual({
      and: [
        { field: 'qty', op: 'in', value: [1, 2] },
        { field: 'qty', op: 'notEquals', value: 2 }
      ]
    })
  })

  it('keeps decimals as strings, in either notation', () => {
    expect(compile(amount, '1,5..2.25')).toEqual({
      and: [
        { field: 'amount', op: 'greaterThanOrEquals', value: '1.5' },
        { field: 'amount', op: 'lessThanOrEquals', value: '2.25' }
      ]
    })
    expect(errorKey(qty, '1.5')).toBe('filterBadValue')
  })

  it('reads date words on dates, a span as a range', () => {
    expect(compile(day, 't')).toEqual({ field: 'day', op: 'equals', value: '2026-12-03' })
    expect(compile(day, 'cm')).toEqual({
      and: [
        { field: 'day', op: 'greaterThanOrEquals', value: '2026-12-01' },
        { field: 'day', op: 'lessThanOrEquals', value: '2026-12-31' }
      ]
    })
    expect(compile(day, 't-7..t')).toEqual({
      and: [
        { field: 'day', op: 'greaterThanOrEquals', value: '2026-11-26' },
        { field: 'day', op: 'lessThanOrEquals', value: '2026-12-03' }
      ]
    })
    expect(compile(day, '>cm')).toEqual({ field: 'day', op: 'greaterThan', value: '2026-12-31' })
    expect(compile(day, '<cm')).toEqual({ field: 'day', op: 'lessThan', value: '2026-12-01' })
    expect(compile(day, '<>2026-12')).toEqual({
      or: [
        { field: 'day', op: 'lessThan', value: '2026-12-01' },
        { field: 'day', op: 'greaterThan', value: '2026-12-31' }
      ]
    })
  })

  it('covers whole local days on a timestamp', () => {
    const start = (y: number, m: number, d: number, h = 0, min = 0): string =>
      new Date(y, m - 1, d, h, min).toISOString().replace(/\.\d{3}Z$/, 'Z')
    expect(compile(at, 't')).toEqual({
      and: [
        { field: 'at', op: 'greaterThanOrEquals', value: start(2026, 12, 3) },
        { field: 'at', op: 'lessThan', value: start(2026, 12, 4) }
      ]
    })
    expect(compile(at, '..2026-12-01')).toEqual({
      field: 'at',
      op: 'lessThan',
      value: start(2026, 12, 2)
    })
    expect(compile(at, '>2026-12-01 14:30')).toEqual({
      field: 'at',
      op: 'greaterThanOrEquals',
      value: start(2026, 12, 1, 14, 31)
    })
  })

  it('reads booleans and enums in either language, and enum patterns', () => {
    expect(compile(enabled, 'oui')).toEqual({ field: 'enabled', op: 'equals', value: true })
    expect(compile(enabled, 'No')).toEqual({ field: 'enabled', op: 'equals', value: false })
    expect(compile(status, 'payee|OPEN')).toEqual({
      field: 'status',
      op: 'in',
      value: ['PAID', 'OPEN']
    })
    expect(compile(status, '<>*ee')).toEqual({
      not: { field: 'status', op: 'in', value: ['PAID', 'VOID'] }
    })
    expect(errorKey(status, 'CLOSED')).toBe('filterBadValue')
  })

  it('refuses what the field does not offer, and misplaced wildcards', () => {
    expect(errorKey(enabled, '>yes')).toBe('filterNotOffered')
    expect(errorKey(qty, '*5*')).toBe('filterWildcard')
    // A text field without "like" (none today): only *x* and x* can be sent.
    expect(errorKey(code, '*bolt')).toBe('filterNotOffered')
    expect(errorKey(code, 'b*lt')).toBe('filterNotOffered')
    expect(errorKey(code, 'wo?d')).toBe('filterNotOffered')
    expect(errorKey(code, '>*a*')).toBe('filterWildcard')
    expect(errorKey(code, "'*a*'")).toBe('none')
  })

  it('looks a reference up by its target title', () => {
    expect(compile(customerId, 'C1|C2')).toEqual({
      lookup: {
        field: 'customerId',
        targetKey: 'customer',
        where: { field: 'customerNo', op: 'in', value: ['C1', 'C2'] },
        negate: false,
        text: 'C1|C2'
      }
    })
    expect(compile(customerId, '<>C1')).toMatchObject({
      lookup: { negate: true, where: { field: 'customerNo', op: 'equals', value: 'C1' } }
    })
    expect(compile(customerId, "''")).toEqual({ field: 'customerId', op: 'isNull', value: true })
  })
})

describe('resolvePlan', () => {
  const plan = compile(customerId, 'C*') as Plan
  const found =
    (ids: number[], more = false) =>
    async (): Promise<{ ids: number[]; more: boolean }> => ({ ids, more })

  it('asks for the ids the target text names', async () => {
    expect(await resolvePlan(plan, found([4, 9]))).toEqual({
      field: 'customerId',
      op: 'in',
      value: [4, 9]
    })
    const negated = compile(customerId, '<>C1') as Plan
    expect(await resolvePlan(negated, found([4]))).toEqual({
      not: { field: 'customerId', op: 'in', value: [4] }
    })
  })

  it('answers no row or every row when nothing matches', async () => {
    expect(await resolvePlan(plan, found([]))).toBe('none')
    expect(await resolvePlan(compile(customerId, '<>C1') as Plan, found([]))).toBe('all')
    const both: Plan = { and: [plan, { field: 'qty', op: 'equals', value: 1 }] }
    expect(await resolvePlan(both, found([]))).toBe('none')
    const either: Plan = { or: [plan, { field: 'qty', op: 'equals', value: 1 }] }
    expect(await resolvePlan(either, found([]))).toEqual({
      field: 'qty',
      op: 'equals',
      value: 1
    })
  })

  it('refuses more matches than it can send', async () => {
    await expect(resolvePlan(plan, found([1], true))).rejects.toMatchObject({
      key: 'filterTooManyMatches'
    })
  })
})

describe('like (once the server offers it)', () => {
  const word = field('word', 'string', { operators: [...ALL, 'like'] })

  it('sends wildcards anywhere as "like", and keeps contains / starts with', () => {
    expect(compile(word, 'w*od')).toEqual({ field: 'word', op: 'like', value: 'w*od' })
    expect(compile(word, '*ood')).toEqual({ field: 'word', op: 'like', value: '*ood' })
    expect(compile(word, 'wo?d')).toEqual({ field: 'word', op: 'like', value: 'wo?d' })
    expect(compile(word, '<>*ood')).toEqual({
      not: { field: 'word', op: 'like', value: '*ood' }
    })
    expect(compile(word, '*ood*')).toEqual({ field: 'word', op: 'contains', value: 'ood' })
    expect(compile(word, 'wo*')).toEqual({ field: 'word', op: 'startsWith', value: 'wo' })
  })

  it('escapes quoted wildcards and backslashes', () => {
    expect(compile(word, "*'5*'")).toEqual({ field: 'word', op: 'like', value: '*5\\*' })
    expect(compile(word, "a'\\'*z")).toEqual({ field: 'word', op: 'like', value: 'a\\\\*z' })
  })

  it('writes a "like" filter back as the text that means it', () => {
    const back = (value: string): string =>
      toExpression(word, { id: 'x', field: 'word', choice: 'like', value, display: value })
    expect(back('w*od')).toBe('w*od')
    expect(back('*5\\*')).toBe("*'5*'")
    for (const text of ['w*od', '*ood', "*'5*'", "a'|'?b"]) {
      const sent = compile(word, text) as { value: string }
      expect(compile(word, back(sent.value)), text).toEqual(sent)
    }
  })
})

describe('toExpression', () => {
  const guided = (
    f: MetaField,
    choice: AppliedFilter['choice'],
    value: unknown,
    display = ''
  ): string => toExpression(f, { id: 'x', field: f.name, choice, value, display })

  it('writes a guided filter as the text meaning the same', () => {
    osLanguage('en-CA')
    expect(guided(code, 'contains', 'bolt')).toBe('*bolt*')
    expect(guided(code, 'startsWith', 'a|b')).toBe("'a|b'*")
    expect(guided(code, 'equals', "O'Brien")).toBe("'O''Brien'")
    expect(guided(qty, 'greaterThanOrEquals', 5)).toBe('>=5')
    expect(guided(qty, 'in', [1, 2], '1, 2')).toBe('1|2')
    expect(guided(status, 'equals', 'PAID', 'Payée')).toBe('Payée')
    expect(guided(customerId, 'equals', 7, 'C007')).toBe('C007')
    expect(guided(code, 'isEmpty', undefined)).toBe("''")
    expect(guided(code, 'isNotEmpty', undefined)).toBe("<>''")
  })

  it('reads back to the same conditions', () => {
    const cases: [MetaField, AppliedFilter['choice'], unknown, string][] = [
      [code, 'contains', 'a|b', ''],
      [code, 'equals', "O'Brien", ''],
      [qty, 'lessThan', 3, ''],
      [amount, 'equals', '12.50', ''],
      [day, 'greaterThan', '2026-01-31', ''],
      [status, 'in', ['OPEN', 'VOID'], 'Ouverte, Annulée']
    ]
    for (const [f, choice, value, display] of cases) {
      const filter: AppliedFilter = { id: 'x', field: f.name, choice, value, display }
      const fromText = compile(f, toExpression(f, filter))
      const direct = toPlan({ fields: [f] } as unknown as MetaResource, [filter], ctx) as FilterNode
      expect(fromText, `${f.name} ${choice}`).toEqual(direct)
    }
  })
})
