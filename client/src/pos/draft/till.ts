import { createContext, useContext } from 'react'
import type { ApprovalRequest, Approver, Ask } from './approvals'
import type { CustomerEntry } from './customers'
import type { Drawer, Movement, MoveKind, Report } from './drawer'
import type { Bi, Cart, Category, Customer, Discount, Found, Line, Product, Tender } from './model'
import type { Cashier, Permission, Right } from './permissions'

/**
 * What the right side shows over the cart's actions, one deep or more. `tried`: what
 * was asked for when an approval opened over it, kept in case it is not given.
 */
export type Pane =
  | { name: 'line'; id: number }
  | { name: 'price'; id: number; tried?: string }
  | { name: 'lineDiscount'; id: number; tried?: Discount }
  | { name: 'lineTax'; id: number }
  | { name: 'lineNote'; id: number }
  | { name: 'fulfilment' }
  | { name: 'discount'; tried?: Discount }
  | { name: 'tax' }
  | { name: 'staff' }
  | { name: 'note' }
  | { name: 'more' }
  | { name: 'pay'; tried?: string; approved?: ApprovedRefund }
  | { name: 'void' }
  | { name: 'cashier' }
  | { name: 'approval'; request: ApprovalRequest }
  | { name: 'done'; title: Bi; change: number }

/**
 * A table shown on the left in the cart's place, its actions on the right. What
 * was typed and chosen in it is kept while another opens over it.
 */
export type ListPane =
  | { name: 'products'; text?: string; category?: Category; at?: string; typed?: boolean }
  /** By site, and what is to arrive; with a line: to choose where it comes from. */
  | { name: 'stock'; no: string; line?: number }
  | { name: 'batches'; no: string; line?: number }
  | { name: 'customer' }
  | { name: 'newCustomer' }
  | { name: 'find'; kind?: Found['kind']; text?: string }
  | { name: 'receipt'; no: string; picked?: number[] }
  /** The drawer's day; with `move`, one more is being recorded. */
  | { name: 'drawer'; move?: MoveKind; tried?: MoveEntry }
  | { name: 'count'; to: 'open' | 'close' }
  /** What stays in the drawer once counted. */
  | { name: 'float' }
  | { name: 'report'; report: Report }

/** A movement as typed so far. */
export interface MoveEntry {
  typed: string
  reason: number
  note: string
}

/** The tables of the till itself: no customer nor cart while they show. */
const TILL_LISTS = ['drawer', 'count', 'float', 'report']
const LISTS = [
  'products',
  'stock',
  'batches',
  'customer',
  'newCustomer',
  'find',
  'receipt',
  ...TILL_LISTS
]
export const isTillList = (pane: Pane | ListPane): boolean => TILL_LISTS.includes(pane.name)
/** What opens while the till is closed. */
export const isForClosed = (pane: Pane | ListPane): boolean =>
  ['count', 'report', 'cashier'].includes(pane.name)
export const isList = (pane: Pane | ListPane): pane is ListPane => LISTS.includes(pane.name)

/** A refund on another tender, as approved: that tender, that amount, nothing else. */
export interface ApprovedRefund {
  tender: Tender
  cents: number
  by: string
}

/** What every part of the till draft shares. */
export interface Till {
  cart: Cart
  /** Changes the cart; a loaded order's header changes mark it as touched. */
  patch: (change: Partial<Cart>) => void
  patchLine: (id: number, change: Partial<Line>) => void
  /** Another cart altogether: an order or a held cart loaded back, or a new one. */
  load: (cart: Cart) => void
  removeLine: (id: number) => void
  /** Adds to the cart; false when it may not change now. Another site makes it an order. */
  add: (product: Product, qty: number, from?: { source: string; arrives?: string }) => boolean
  setSource: (id: number, source: string, arrives?: string) => void
  /** Opens over what is shown; `keep`: what a list remembers for when it comes back. */
  open: (
    pane: Pane | ListPane,
    keep?: Partial<ListPane> | { tried?: Discount | string; approved?: undefined }
  ) => void
  /** Asks a supervisor; `keep` as for open. */
  ask: (request: ApprovalRequest, keep?: Parameters<Till['open']>[1]) => void
  approve: (by: Approver, request: ApprovalRequest) => void
  customers: Customer[]
  /** Puts them on the cart and leaves the customers; `created`: they are new. */
  pickCustomer: (customer: Customer, created?: boolean) => void
  /** A new customer as typed so far: leaving the form loses nothing. */
  entry: CustomerEntry
  setEntry: (entry: CustomerEntry) => void
  cashier: Cashier
  /** Another cashier signs in at the same till, on the same cart. */
  signIn: (cashier: Cashier) => void
  /** Whether the cashier may: alone, with an approval, or not at all. */
  can: (permission: Permission) => Right
  /** Runs it at once, or once approved. */
  allow: (
    permission: Permission,
    asked: Ask,
    run: (approvedBy?: string) => void,
    keep?: Parameters<Till['open']>[1]
  ) => void
  drawer: Drawer
  openTill: () => void
  closeTill: (left: number) => void
  record: (move: Pick<Movement, 'kind' | 'cents' | 'what' | 'note' | 'approvedBy'>) => void
  /** Payment goes on with a tender that was just approved. */
  payWith: (approved: ApprovedRefund) => void
  /** Adds, opens or loads what a code names; false: nothing has it. */
  resolve: (code: string, qty: number) => boolean
  back: () => void
  home: () => void
  say: (message: Bi) => void
  /** Where the input bar and the right side are drawn by whoever needs them. */
  barSlot: HTMLElement | null
  rightSlot: HTMLElement | null
  /** The totals' place, under the table. */
  footSlot: HTMLElement | null
  l: (en: string, fr: string) => string
  tr: (text: Bi) => string
  money: (cents: number) => string
  date: (iso: string) => string
}

export const TillContext = createContext<Till | null>(null)

export function useTill(): Till {
  const till = useContext(TillContext)
  if (!till) throw new Error('useTill outside the till')
  return till
}
