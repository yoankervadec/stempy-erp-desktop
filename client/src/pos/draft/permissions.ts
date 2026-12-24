import type { Bi } from './model'

/**
 * DRAFT. What the signed-in cashier may do, as their POS role would say it: the
 * server sends the permissions and the limits, the till shows, asks or hides.
 */
export type Permission =
  | 'pos.transaction.void'
  | 'pos.receipt.reprint'
  | 'pos.cash.noSale'
  | 'pos.cash.paidOut'
  | 'pos.cash.paidIn'
  | 'pos.cash.drop'
  | 'pos.session.open'
  | 'pos.session.close'
  | 'pos.report.read'

/** What the server takes from someone else's approval (API_GUIDE 13o). */
const APPROVABLE: Permission[] = [
  'pos.transaction.void',
  'pos.receipt.reprint',
  'pos.cash.noSale',
  'pos.cash.paidOut'
]

export interface Cashier {
  id: string
  name: string
  short: string
  /** The draft's explanation of the role. */
  role: Bi
  /** The most given alone, in percent. */
  limits: { line: number; price: number; cart: number }
  has: Permission[]
}

export const CASHIERS: Cashier[] = [
  {
    id: '112',
    name: 'Julie Paquette',
    short: 'Julie P.',
    role: [
      'Cashier: opens, drops, closes, voids alone',
      'Caissière : ouvre, dépose, ferme, annule seule'
    ],
    limits: { line: 10, price: 10, cart: 5 },
    has: ['pos.transaction.void', 'pos.cash.drop', 'pos.session.open', 'pos.session.close']
  },
  {
    id: '118',
    name: 'Kevin Ouellet',
    short: 'Kevin O.',
    role: ['New cashier: sells, nothing else alone', "Nouveau : vend, rien d'autre seul"],
    limits: { line: 0, price: 0, cart: 0 },
    has: []
  },
  {
    id: '201',
    name: 'Nadia Haddad',
    short: 'Nadia H.',
    role: ['Supervisor: everything, up to 25 % off', "Superviseure : tout, jusqu'à 25 % de rabais"],
    limits: { line: 25, price: 25, cart: 25 },
    has: [
      ...APPROVABLE,
      'pos.cash.paidIn',
      'pos.cash.drop',
      'pos.session.open',
      'pos.session.close',
      'pos.report.read'
    ]
  }
]

/** yes: a plain button; ask: the button asks for an approval; no: no button. */
export type Right = 'yes' | 'ask' | 'no'

export const rightOf = (cashier: Cashier, permission: Permission): Right =>
  cashier.has.includes(permission) ? 'yes' : APPROVABLE.includes(permission) ? 'ask' : 'no'
