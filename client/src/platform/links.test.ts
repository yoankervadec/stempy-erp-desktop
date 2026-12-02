import { describe, expect, it } from 'vitest'
import { formatLink, isLinkable, parseLink } from './links'

describe('parseLink', () => {
  it('reads a record, a list, a report with its parameters, a screen, home', () => {
    expect(parseLink('stempy://LCS/r/salesInvoice/4')).toEqual({
      company: 'LCS',
      path: '/r/salesInvoice/4'
    })
    expect(parseLink(' stempy://LCS/r/customer/ ')).toEqual({ company: 'LCS', path: '/r/customer' })
    expect(parseLink('stempy://LCS/reports/glTrialBalance?from=2026-01-01')).toEqual({
      company: 'LCS',
      path: '/reports/glTrialBalance',
      search: '?from=2026-01-01'
    })
    expect(parseLink('stempy://LCS/s/member')).toEqual({ company: 'LCS', path: '/s/member' })
    expect(parseLink('stempy://LCS')).toEqual({ company: 'LCS', path: '/' })
  })
  it('refuses what is not a route of the app', () => {
    expect(parseLink('https://LCS/r/customer')).toBeNull()
    expect(parseLink('stempy://LCS/r/../etc')).toBeNull()
    expect(parseLink('stempy://LCS/r/customer/abc')).toBeNull()
    expect(parseLink('stempy://LCS/admin')).toBeNull()
    expect(parseLink('hello')).toBeNull()
  })
  it('round-trips through formatLink', () => {
    const link = { company: 'LCS', path: '/reports/x', search: '?a=1' }
    expect(parseLink(formatLink(link))).toEqual(link)
  })
})

describe('isLinkable', () => {
  it('accepts the app routes only', () => {
    expect(isLinkable('/r/customer/new')).toBe(true)
    expect(isLinkable('/reports/glTrialBalance')).toBe(true)
    expect(isLinkable('/nope')).toBe(false)
  })
})
