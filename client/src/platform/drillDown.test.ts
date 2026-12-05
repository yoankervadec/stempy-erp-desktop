import { describe, expect, it } from 'vitest'
import type { Link, MetaReport, MetaResource } from '../api/types'
import { decodeListFilter, resolveLink, targetPath, REPORT_FORM_ONLY } from './drillDown'

const meta = {
  resources: [{ key: 'glJournalEntry' }, { key: 'salesInvoice' }] as MetaResource[],
  reports: [
    {
      key: 'glAccountLedger',
      params: [
        { name: 'accountNo', required: true },
        { name: 'from', required: false },
        { name: 'to', required: true }
      ]
    }
  ] as MetaReport[]
}

const ledger: Link = {
  report: 'glAccountLedger',
  params: { accountNo: { row: 'accountNo' }, from: { param: 'from' }, to: { param: 'to' } },
  unless: 'isHeading'
}

describe('resolveLink', () => {
  it('fills a report link from the row and the run', () => {
    const target = resolveLink(
      ledger,
      {
        row: { accountNo: '1100', isHeading: false },
        params: { from: '2026-01-01', to: '2026-12-31' }
      },
      meta
    )
    expect(target).toEqual({
      kind: 'report',
      report: 'glAccountLedger',
      params: { accountNo: '1100', from: '2026-01-01', to: '2026-12-31' }
    })
  })

  it('leaves empty values out, and is off where `unless` holds', () => {
    expect(
      resolveLink(ledger, { row: { accountNo: '1100' }, params: { to: '2026-12-31' } }, meta)
    ).toMatchObject({ params: { accountNo: '1100', to: '2026-12-31' } })
    expect(resolveLink(ledger, { row: { accountNo: '1', isHeading: true } }, meta)).toBeNull()
  })

  it('opens a record of the resource named for the row type, or nothing', () => {
    const link: Link = {
      record: { by: { row: 'sourceType' }, resources: { 'sales.invoice': 'salesInvoice' } },
      id: { row: 'sourceId' }
    }
    expect(resolveLink(link, { row: { sourceType: 'sales.invoice', sourceId: 12 } }, meta)).toEqual(
      {
        kind: 'record',
        resource: 'salesInvoice',
        id: 12
      }
    )
    expect(resolveLink(link, { row: { sourceType: 'MANUAL', sourceId: 12 } }, meta)).toBeNull()
    expect(
      resolveLink(link, { row: { sourceType: 'sales.invoice', sourceId: null } }, meta)
    ).toBeNull()
  })

  it('reads nested row paths, and drops a target /meta does not list', () => {
    const link: Link = { record: 'glJournalEntry', id: { row: 'entry.id' } }
    expect(resolveLink(link, { row: { entry: { id: '7' } } }, meta)).toMatchObject({ id: 7 })
    expect(resolveLink({ record: 'secret', id: { value: 1 } }, {}, meta)).toBeNull()
    expect(resolveLink(null, {}, meta)).toBeNull()
  })

  it('fills a list link, and gives none when a value is missing', () => {
    const link: Link = {
      list: 'glJournalEntry',
      where: {
        and: [
          { field: 'sourceType', op: 'equals', value: { value: 'sales.invoice' } },
          { field: 'sourceId', op: 'equals', value: { row: 'id' } }
        ]
      }
    }
    const target = resolveLink(link, { row: { id: 5 } }, meta)
    expect(target).toEqual({
      kind: 'list',
      resource: 'glJournalEntry',
      where: [
        { field: 'sourceType', op: 'equals', value: 'sales.invoice' },
        { field: 'sourceId', op: 'equals', value: 5 }
      ]
    })
    expect(resolveLink(link, { row: {} }, meta)).toBeNull()
  })
})

describe('targetPath', () => {
  it('runs a report whose required parameters are set, else only fills its form', () => {
    expect(
      targetPath(
        {
          kind: 'report',
          report: 'glAccountLedger',
          params: { accountNo: '1100', to: '2026-12-31' }
        },
        meta
      )
    ).toBe('/reports/glAccountLedger?accountNo=1100&to=2026-12-31')
    expect(
      targetPath({ kind: 'report', report: 'glAccountLedger', params: { accountNo: '1100' } }, meta)
    ).toBe(`/reports/glAccountLedger?accountNo=1100&${REPORT_FORM_ONLY}=1`)
  })

  it("carries a list's conditions in its query string, read back as they were", () => {
    const where = [{ field: 'sourceId', op: 'in' as const, value: [1, 2] }]
    const path = targetPath({ kind: 'list', resource: 'glJournalEntry', where }, meta)
    const query = new URLSearchParams(path.slice(path.indexOf('?')))
    expect(decodeListFilter(query.get('filter') ?? undefined)).toEqual(where)
  })

  it('refuses a filter that is not one', () => {
    expect(decodeListFilter('[{"field":"x","op":"drop","value":1}]')).toBeNull()
    expect(decodeListFilter('{"a":1}')).toBeNull()
    expect(decodeListFilter('nope')).toBeNull()
    expect(decodeListFilter(undefined)).toBeNull()
  })
})
