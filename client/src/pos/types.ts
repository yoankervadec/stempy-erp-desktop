import type { FieldError } from '../api/types'

/**
 * The till's wire types (API_GUIDE 13k to 13p), the keys this client reads only.
 * Decimals are strings, as everywhere.
 */

export interface Employee {
  id: number
  employeeNo: string
  name: string
}

export interface DrawerSession {
  id: number
  sessionNo: string
  businessDate: string
  openedAt: string
  openedBy: Employee
  openingFloat: string
}

export interface Drawer {
  register: { id: number; code: string; name: string }
  hasCashDrawer: boolean
  store: { id: number; code: string; name: string }
  /** The open session; null: the till is closed. */
  session: DrawerSession | null
  /** What the last closing left in the drawer. */
  lastClosingFloat: string
  warnings: FieldError[]
}

/** GET /pos/drawer/..., a float or a tender: a total, or by note and coin. */
export type Count = { amount: string } | { denominations: { value: string; count: number }[] }

export type MoveKind = 'DROP' | 'PAID_IN' | 'PAID_OUT' | 'NO_SALE'

export interface Movement {
  id: number
  movementNo: string
  kind: MoveKind
  amount: string
  reasonCode: string | null
  note: string | null
  employee: Employee
  approvedBy: Employee | null
  createdAt: string
}

export interface Tally {
  transactions: number
  total: string
}

export interface Report {
  report: 'X' | 'Z'
  sessionNo: string
  openedAt: string
  openedBy: Employee
  closedAt: string | null
  closedBy: Employee | null
  openingFloat: string
  movements: Movement[]
  totals: {
    drops: number
    dropTotal: string
    paidInTotal: string
    paidOutTotal: string
    noSales: number
  }
  /**
   * `onAccount`: charged to accounts; `accountPayments`: paid on them, not sales (13s).
   * `taxExempt`: before tax (13t).
   */
  sales: Tally & {
    returns: Tally
    priceAdjustments?: Tally
    onAccount?: Tally
    accountPayments?: Tally
    taxExempt?: Tally
  }
  tenders: {
    tenderTypeId: number
    name: string
    expected: string
    counted: string | null
    overShort: string | null
  }[]
  cashExpected: string | null
  cashOverShort: string | null
  closingFloat: string | null
  cashToSafe: string | null
}

/** A product of the cart, sold or brought back. */
export interface CartLine {
  id: number
  lineNo: number
  lineKind: 'SALE' | 'RETURN' | 'PRICE_ADJUSTMENT'
  productId: number
  description: string
  quantity: string
  unitOfMeasureId: number
  listPrice: string | null
  unitPrice: string
  priceOverrideReasonCode: string | null
  discountPercent: string | null
  discountAmount: string | null
  discountReasonCode: string | null
  approvedByEmployeeId: number | null
  /** The receipt's line a return brings back, or whose price dropped; null: brought back without a receipt (13q). */
  returnOfLineId?: number | null
  /** Sold at the price of that day, and why (13r); null: today's. */
  priceDate?: string | null
  priceDateReasonCode?: string | null
  /** A line of a customer order being changed: its quantity and unit stay (13y). */
  replacesOrderLineId?: number | null
  lineAmount: string
}

/** A payment, among the cart's lines after its products; `checkout` says what they come to. */
export interface PaymentLine {
  /** The payment's id in `checkout.payments` and in the payment routes. */
  id: number
  lineNo: number
  lineKind: 'PAYMENT'
  /** The tender's name. */
  description: string
  tenderTypeId: number
  paymentAmount: string
  paymentStatus: Payment['status']
  paymentReference: string | null
  cardLast4: string | null
}

export interface Cart {
  id: number
  version: number
  status: 'OPEN' | 'SUSPENDED' | 'COMPLETED' | 'VOIDED' | 'QUOTE'
  /** Once completed; absent before. */
  receiptNo?: string | null
  /** A post-void: the receipt it undoes. Nothing on it changes, it is refunded or voided (13q). */
  postVoidOfId?: number | null
  /** What a customer pays on their account: a cart of its own, without lines (13s). */
  accountPayment?: string | null
  /** Once completed: what the customer owes after it, below zero for a credit. */
  accountBalance?: string | null
  customerId: number | null
  openedByEmployeeId: number
  /** Who the sale counts for: whoever opened the cart, until changed. */
  salesStaffId: number | null
  /** The taxes not charged, by its type's code; the customer's card on file fills it (13t). */
  taxExemptionCode: string | null
  taxExemptionNumber: string | null
  /** Whose certificate, when it is not the customer's. */
  taxExemptionHolder: string | null
  note: string | null
  discountPercent: string | null
  discountAmount: string | null
  discountReasonCode: string | null
  subtotal: string
  lineDiscountTotal: string
  orderDiscountTotal: string
  gstAmount: string
  hstAmount: string
  qstAmount: string
  pstAmount: string
  total: string
  /** Absent once completed or voided. Read through `productLines` and `paymentLines`. */
  lines?: (CartLine | PaymentLine)[]
  _refs?: Record<string, { id: number; title: string; subtitle?: string | null } | undefined>
}

/** A PATCH that charges the taxes again. */
export const NO_EXEMPTION = {
  taxExemptionCode: null,
  taxExemptionNumber: null,
  taxExemptionHolder: null
}

/** What is sold or brought back: what is counted and changed. */
export const productLines = (cart: Cart | null): CartLine[] =>
  (cart?.lines ?? []).filter((x) => x.lineKind !== 'PAYMENT')

/** What was paid, or is on the terminal; a voided or refused payment counts for nothing. */
export const paymentLines = (cart: Cart | null): PaymentLine[] =>
  (cart?.lines ?? [])
    .filter((x) => x.lineKind === 'PAYMENT')
    .filter((x) => x.paymentStatus === 'APPROVED' || x.paymentStatus === 'PENDING')

export type TenderKind = 'CASH' | 'CHEQUE' | 'CARD' | 'GIFT_CARD' | 'STORE_CREDIT' | 'ON_ACCOUNT'

export interface TenderType {
  id: number
  code: string
  name: string
  kind: TenderKind
  isCounted: boolean
  mayRefund: boolean
}

export interface Payment {
  id: number
  tenderType: { id: number; code: string; name: string; kind: TenderKind }
  amount: string
  reference: string | null
  bank: string | null
  cardLast4: string | null
  /** PENDING: on the card terminal. Only an approved one is money taken. */
  status: 'PENDING' | 'APPROVED' | 'DECLINED' | 'CANCELLED' | 'TIMED_OUT' | 'VOIDED'
  /** Why the terminal took nothing, in its own words. */
  terminalMessage: string | null
}

export interface Checkout {
  total: string
  paid: string
  /** Left to pay exactly; below zero: to give back. */
  balance: string
  /** The same in cash, to the nickel. */
  cashDue: string
  change: string
  settled: boolean
  payments: Payment[]
}

export interface CartAnswer {
  cart: Cart
  checkout: Checkout
  warnings: FieldError[]
  /** Scans only: the ones not added. */
  rejected?: FieldError[]
}

export interface SuspendedCart {
  id: number
  customer: { id: number; customerNo: string; name: string } | null
  note: string | null
  total: string
  lines: number
  suspendedAt: string
  suspendedBy: Employee
}

export interface ReceiptRow {
  id: number
  receiptNo: string
  businessDate: string
  store: { id: number; code: string }
  customer: { id: number; customerNo: string; name: string } | null
  total: string
  lines: number
}

export interface ReceiptLine {
  id: number
  productId: number
  productNo: string
  description: string
  quantity: string
  remaining: string
  refundable: string
}

export interface ReceiptDetail {
  receipt: ReceiptRow
  late: boolean
  lines: ReceiptLine[]
}

export interface ReasonCode {
  code: string
  name: string
  kind: string
}

export interface CustomerRow {
  id: number
  customerNo: string
  name: string
  phone: string | null
  city: string | null
}

export interface TaxExemptionType {
  code: string
  name: string
  numberRequired: boolean
}

/** GET /pos/till-setup (13z). */
export interface TillSetup {
  currency: { id: number; code: string }
  tenderTypes: TenderType[]
  reasonCodes: ReasonCode[]
  /** Who may work at this store, by name. */
  salesStaff: Employee[]
  taxExemptions: TaxExemptionType[]
  settings: {
    /**
     * NONE: the cashier types what a standalone terminal answered. Anything else: the
     * server asks the terminal; MOCK, it plays one and nobody is charged.
     */
    cardTerminal: string
  }
}

/** POST /pos/availability (13z), one product: in its stock unit. */
export interface Availability {
  productId: number
  /** At this store. */
  available: string
  others: { siteId: number; code: string; name: string; available: string }[]
  /** Only MANUAL is a date someone was told; the others, how long it takes if ordered today. */
  nextReceipt: { date: string; source: string; fromSiteCode?: string | null } | null
}

export interface AvailabilityAnswer {
  workDate: string
  data: Availability[]
}

/** A supervisor's staff ID and PIN, sent again with the request refused (13o). */
export interface Approval {
  employeeNo: string
  pin: string
}

/** Any print route's answer, without the bytes; no layout: only the drawer opens. */
export interface PrintAnswer {
  layout: { columns: number; plain: string } | null
}
