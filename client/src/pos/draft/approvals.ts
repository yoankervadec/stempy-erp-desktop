import { FOUND, type Bi, type Cart, type Discount, type Tender } from './model'

/**
 * DRAFT. What the cashier may not do alone, and who may allow it. A stand-in for
 * the server, which decides all of it (API_GUIDE 13o): it refuses the change, and
 * the same change is sent again with the approver's staff ID and PIN.
 */

/** Days after which a return is late. */
const RETURN_DAYS = 30
const TODAY = '2026-12-23'

export interface Approver {
  id: string
  pin: string
  name: string
  /** The most they may approve, in percent. */
  limit: number
}

/** The draft's two approvers; shown on the pane, since nobody could guess them. */
export const APPROVERS: Approver[] = [
  { id: '201', pin: '2468', name: 'Nadia Haddad', limit: 25 },
  { id: '100', pin: '0137', name: 'Robert Gagnon', limit: 100 }
]

/** One thing asked: a permission, or a percentage above a limit. */
export interface Ask {
  title: Bi
  detail: Bi
  percent?: number
}

export interface ApprovalRequest {
  /** One approver must cover all of them. */
  asks: Ask[]
  /** What the cashier may do alone instead. */
  within?: { label: Bi; run: () => void }
  onApproved: (by: Approver) => void
}

export const percentOf = (d: Discount | undefined, gross: number): number =>
  !d ? 0 : d.kind === 'percent' ? d.value : gross > 0 ? (d.value / gross) * 100 : 0

/** "12.5": at most one decimal, for a sentence. */
export const shortPercent = (n: number): string => String(Math.round(n * 10) / 10)

export function isLate(receiptNo: string): boolean {
  const sold = FOUND.find((f) => f.no === receiptNo)?.date ?? TODAY
  return (Date.parse(TODAY) - Date.parse(sold)) / 86_400_000 > RETURN_DAYS
}

/** What the receipts being returned were paid with: a refund goes back on it. */
export function originalTenders(cart: Cart): Tender[] {
  const receipts = new Set(cart.lines.map((x) => x.returnOf))
  return FOUND.flatMap((f) => (f.paidWith && receipts.has(f.no) ? [f.paidWith] : []))
}
