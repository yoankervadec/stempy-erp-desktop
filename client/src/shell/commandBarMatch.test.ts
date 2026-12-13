import { describe, expect, it } from 'vitest'
import type { Command } from '../platform/commands'
import { looseness, pickFor, rank, remember, termsOf } from './commandBarMatch'

const cmd = (id: string, label: string, hint?: string): Command => ({
  id,
  label,
  hint,
  run: () => {}
})
const customers = cmd('customers', 'Customers', 'Sales')
const invoices = cmd('invoices', 'Sales invoices', 'Sales')
const ledger = cmd('ledger', 'Account ledger', 'General ledger')
const accounts = cmd('accounts', 'Accounts', 'General ledger')
const all = [accounts, customers, invoices, ledger]
const ids = (c: Command[]): string[] => c.map((x) => x.id)

describe('looseness', () => {
  it('matches words as typed, accents and case aside', () => {
    expect(looseness(cmd('x', 'Écritures de journal'), termsOf('ecri JOUR'))).toBe(0)
  })

  it('matches a word with letters left out, from its first letter', () => {
    expect(looseness(customers, termsOf('custmr'))).toBe(1)
    expect(looseness(invoices, termsOf('sls inv'))).toBe(1)
  })

  it('does not match short words loosely, nor letters out of order or mid-word', () => {
    expect(looseness(customers, termsOf('cs'))).toBeNull()
    expect(looseness(customers, termsOf('cmsuto'))).toBeNull()
    expect(looseness(customers, termsOf('stmr'))).toBeNull()
  })
})

describe('rank', () => {
  it('puts matches as typed before loose ones, then labels that start with them', () => {
    // "Crust list" holds c, u, s, t in order: a loose match for "cust", listed first.
    const crust = cmd('crust', 'Crust list')
    expect(ids(rank([crust, customers], termsOf('cust')))).toEqual(['customers', 'crust'])
    expect(ids(rank(all, termsOf('sales')))).toEqual(['invoices', 'customers'])
  })

  it('puts the command picked last first', () => {
    expect(ids(rank(all, termsOf('ledger'), 'accounts'))).toEqual(['accounts', 'ledger'])
  })

  it('keeps every command when nothing is typed', () => {
    expect(rank(all, [])).toBe(all)
  })
})

describe('picks', () => {
  it('finds what was picked for the same text, or for a longer one it starts', () => {
    let picks = remember([], 'Invoice', 'invoices')
    picks = remember(picks, ' cust ', 'customers')
    expect(pickFor(picks, 'invoice')).toBe('invoices')
    expect(pickFor(picks, 'inv')).toBe('invoices')
    expect(pickFor(picks, 'CUST')).toBe('customers')
    expect(pickFor(picks, 'i')).toBeNull()
    expect(pickFor(picks, '')).toBeNull()
  })

  it('keeps the latest pick for a text, first', () => {
    let picks = remember([], 'inv', 'invoices')
    picks = remember(picks, 'led', 'ledger')
    picks = remember(picks, 'inv', 'accounts')
    expect(picks).toEqual([
      { q: 'inv', id: 'accounts' },
      { q: 'led', id: 'ledger' }
    ])
  })

  it('keeps at most 50', () => {
    let picks = remember([], 'q0', 'x')
    for (let i = 1; i < 60; i++) picks = remember(picks, `q${i}`, 'x')
    expect(picks).toHaveLength(50)
    expect(picks[0].q).toBe('q59')
  })
})
