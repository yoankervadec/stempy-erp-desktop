import { createContext, useContext } from 'react'
import type { ApiRequest, PosSessionInfo } from '../../../src/shared/bridge'
import type { CartState, CartStore } from './cartStore'
import type { Catalog } from './catalog'
import type { PosText } from './texts'
import type { Approval, Cart, CartLine, Checkout, Drawer, MoveKind, Payment, Report } from './types'

/** What the right side shows over the cart's actions, one deep or more. */
export type Pane =
  | { name: 'line'; id: number }
  | { name: 'price'; id: number }
  | { name: 'pastPrice'; id: number }
  | { name: 'lineDiscount'; id: number }
  | { name: 'discount' }
  | { name: 'note' }
  | { name: 'tax' }
  | { name: 'pay' }
  | { name: 'void' }
  | { name: 'done'; cart: Cart; checkout: Checkout }

/** A table on the left in the cart's place, its actions on the right. */
export type ListPane =
  /**
   * `typed`: opened by typing over the cart, and closed again by erasing it.
   * `returning`: for what comes back without a receipt.
   */
  | { name: 'products'; text?: string; typed?: boolean; returning?: boolean }
  /** `paying`: they are here to pay on their account, the amount is asked next. */
  | { name: 'customer'; paying?: boolean }
  /** Who the cart is for. */
  | { name: 'profile'; paying?: boolean }
  /** Who the sale counts for. */
  | { name: 'staff' }
  | { name: 'find'; kind?: 'held' | 'receipt'; text?: string }
  | { name: 'receipt'; id: number }
  /** The same receipt, about to be undone. */
  | { name: 'postVoid'; id: number }
  /** The same, for what has a lower price since. */
  | { name: 'adjust'; id: number }
  /** The drawer's day; with `move`, one more is being recorded. */
  | { name: 'drawer'; move?: MoveKind }
  | { name: 'count'; to: 'open' | 'close' }
  /** What stays in the drawer once counted. */
  | { name: 'float' }
  | { name: 'report'; report: Report }

const TILL_LISTS = ['drawer', 'count', 'float', 'report']
const LISTS = [
  'products',
  'customer',
  'profile',
  'staff',
  'find',
  'receipt',
  'postVoid',
  'adjust',
  ...TILL_LISTS
]
export const isList = (pane: Pane | ListPane): pane is ListPane => LISTS.includes(pane.name)
/** The tables of the till itself: no customer nor cart while they show. */
export const isTillList = (pane: Pane | ListPane): boolean => TILL_LISTS.includes(pane.name)
/** What opens while the till is closed. */
export const isForClosed = (pane: Pane | ListPane): boolean =>
  ['count', 'report'].includes(pane.name)

/**
 * Why the server would refuse another quantity, or null: an order's line has the
 * order's, a price adjustment the units the customer still has.
 */
export const fixedQuantity = (line: CartLine): PosText | null =>
  line.lineKind === 'PRICE_ADJUSTMENT'
    ? 'adjustedFixed'
    : line.replacesOrderLineId != null
      ? 'quantityFixed'
      : null

/** The payment the card terminal has not answered yet. */
export const onTerminal = (checkout: Checkout | null): Payment | undefined =>
  checkout?.payments.find((p) => p.status === 'PENDING')

/** As the server: a cart with payments does not change. What to do first, or null. */
export const heldByPayment = (checkout: Checkout | null): PosText | null =>
  onTerminal(checkout)
    ? 'waitForTerminal'
    : checkout?.payments.some((p) => p.status === 'APPROVED')
      ? 'voidPaymentsFirst'
      : null

/**
 * The same for the whole cart: a post-void does not change either, it is refunded or
 * voided; nor does a payment on account take products.
 */
export const heldCart = ({ cart, checkout }: CartState): PosText | null =>
  heldByPayment(checkout) ??
  (cart?.postVoidOfId != null
    ? 'postVoidLocked'
    : cart?.accountPayment != null
      ? 'accountPaymentAlone'
      : null)

/** POS permissions the till looks at to show a button; the server checks them all again. */
export type PosPermission =
  | 'pos.session.open'
  | 'pos.session.close'
  | 'pos.report.read'
  | 'pos.cash.drop'
  | 'pos.cash.paidIn'
  | 'pos.return.make'

/** Something a supervisor is asked for: the request refused, to send again. */
export interface ApprovalRequest {
  title: string
  /** What the server said about it. */
  details: string[]
  /** Sends it again; settles once it is done, rejects when the approver is refused. */
  submit: (approval: Approval) => Promise<void>
}

/** Cash as typed while counting, by note and coin (cents) or as one total; the others by id. */
export interface CountEntry {
  whole: boolean
  values: Record<string, string>
}

export interface Till {
  info: PosSessionInfo
  drawer: Drawer
  setDrawer: (drawer: Drawer) => void
  store: CartStore
  state: CartState
  catalog: Catalog
  can: (permission: PosPermission) => boolean
  open: (pane: Pane | ListPane) => void
  back: () => void
  home: () => void
  say: (message: string) => void
  /** Says a refusal, and reads the drawer again when it is the drawer that moved. */
  report: (error: unknown) => void
  /**
   * Sends something, then `done`. Refused for want of a permission or above a limit,
   * a supervisor is asked, and the same is sent again with their approval.
   */
  attempt: <T>(
    title: string,
    send: (approval?: Approval) => Promise<T>,
    done?: (answer: T) => void,
    /** Shows the refusal itself (true) instead of the notice. */
    refused?: (error: unknown) => boolean
  ) => void
  /** Adds a scanned or typed code; false: it reads as words, to be searched. */
  resolve: (code: string, quantity: string) => boolean
  lineOf: (id: number) => CartLine | undefined
  /** Opens the pad on a line's quantity. */
  askQuantity: (id: number) => void
  complete: () => void
  /** The receipt of the sale just completed, or a copy of an older one. */
  print: Printing
  /** The drawer's kick, its slips and the reports on paper. */
  slips: Slips
  count: CountEntry
  setCount: (count: CountEntry) => void
  signOut: () => void
}

/** What became of a receipt or a slip sent to the printer. */
export type PrintState =
  | { status: 'none' }
  | { status: 'printing' }
  | { status: 'printed'; printer: string }
  /** `error` null: the workstation has no printer. `plain`: the paper as text. */
  | { status: 'failed'; error: string | null; plain: string; again: () => void }

export interface Printing {
  state: PrintState
  /** The original, right after the sale. */
  original: (cartId: number) => void
  /** A copy: a supervisor may have to agree. `gift`: without prices. */
  copy: (cartId: number, receiptNo: string, gift?: boolean) => void
  clear: () => void
}

export interface Slips {
  state: PrintState
  /**
   * Does it and hands its job to the printer. `trouble`: the drawer did not open.
   * `reprint`: what asks for the same paper again, when it is not the request itself.
   */
  send: <T>(
    request: ApiRequest,
    reprint?: ApiRequest
  ) => Promise<{ body: T; trouble: string | null }>
  clear: () => void
}

export const NO_COUNT: CountEntry = { whole: false, values: {} }

export const TillContext = createContext<Till | null>(null)

export function useTill(): Till {
  const till = useContext(TillContext)
  if (!till) throw new Error('useTill outside the till')
  return till
}
