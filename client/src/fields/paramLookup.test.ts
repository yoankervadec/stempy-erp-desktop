import { describe, expect, it } from 'vitest'
import type { MetaParam } from '../api/types'
import { lookupWhere, withParam } from './paramLookup'

function param(name: string, extra: Partial<MetaParam> = {}): MetaParam {
  return { name, label: name, type: 'string', required: false, ...extra }
}

// As the GL ledger declares them.
const account = param('accountNo', {
  lookup: {
    resource: 'glAccount',
    field: 'accountNo',
    where: [{ field: 'isHeading', value: false }]
  }
})
const dimension = param('dimension', {
  lookup: { resource: 'glDimension', field: 'code', where: [] }
})
const value = param('value', {
  lookup: {
    resource: 'glDimensionValue',
    field: 'code',
    where: [{ field: 'dimension.code', param: 'dimension' }]
  }
})
const params = [account, dimension, value]

describe('lookupWhere', () => {
  it('sends a fixed condition as an equals', () => {
    expect(lookupWhere(account.lookup!, params, {})).toEqual({
      field: 'isHeading',
      op: 'equals',
      value: false
    })
  })
  it("takes another param's value, and leaves the condition out while it is empty", () => {
    expect(lookupWhere(value.lookup!, params, { dimension: 'DEPT' })).toEqual({
      field: 'dimension.code',
      op: 'equals',
      value: 'DEPT'
    })
    expect(lookupWhere(value.lookup!, params, { dimension: '' })).toBeUndefined()
    expect(lookupWhere(dimension.lookup!, params, {})).toBeUndefined()
  })
  it('joins several conditions with and', () => {
    const both = {
      ...value.lookup!,
      where: [...value.lookup!.where, { field: 'blocked', value: false }]
    }
    expect(lookupWhere(both, params, { dimension: 'DEPT' })).toEqual({
      and: [
        { field: 'dimension.code', op: 'equals', value: 'DEPT' },
        { field: 'blocked', op: 'equals', value: false }
      ]
    })
  })
})

describe('withParam', () => {
  it('empties a param narrowed by the one that changed', () => {
    const before = { accountNo: '1000', dimension: 'DEPT', value: 'SALES' }
    expect(withParam(params, before, 'dimension', 'AREA')).toEqual({
      accountNo: '1000',
      dimension: 'AREA',
      value: ''
    })
  })
  it('keeps the others when nothing depends on it, or the value is the same', () => {
    const before = { accountNo: '1000', dimension: 'DEPT', value: 'SALES' }
    expect(withParam(params, before, 'accountNo', '2000')).toEqual({ ...before, accountNo: '2000' })
    expect(withParam(params, before, 'dimension', 'DEPT')).toEqual(before)
  })
})
