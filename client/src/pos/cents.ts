/**
 * Amounts as the till types and shows them. The server prices, taxes and totals;
 * this only reads what is typed, sums a count for the screen and offers the next
 * round notes. Whole numbers of cents throughout, never a float.
 */

/** "-12.3400" with 2 digits: -1234. What is past the digits is dropped. */
export function scaled(decimal: string, digits: number): number {
  const m = /^(-?)(\d*)(?:[.,](\d*))?$/.exec(decimal.trim())
  if (!m) return 0
  const whole = Number((m[2] || '0') + (m[3] ?? '').slice(0, digits).padEnd(digits, '0'))
  return m[1] && whole !== 0 ? -whole : whole
}

/** The other way: -1234 with 2 digits is "-12.34". */
export function unscaled(value: number, digits: number): string {
  const s = String(Math.abs(value)).padStart(digits + 1, '0')
  const sign = value < 0 ? '-' : ''
  return digits === 0 ? sign + s : `${sign}${s.slice(0, -digits)}.${s.slice(-digits)}`
}

export const toCents = (decimal: string): number => scaled(decimal, 2)
export const fromCents = (cents: number): string => unscaled(cents, 2)

/** Without its sign: what is left to give back reads as a plain amount. */
export const unsigned = (decimal: string): string => decimal.replace(/^-/, '')

/** Whether a keyboard's text may be an amount on its way: "12.5", "12,50", "". */
export const isAmount = (typed: string): boolean => /^\d{0,9}([.,]\d{0,2})?$/.test(typed)
/** The same for a quantity: up to 4 decimals (the unit's own limit is the server's). */
export const isQuantity = (typed: string): boolean => /^\d{0,7}([.,]\d{0,4})?$/.test(typed)

/** What was typed, as the server takes a decimal: "12,5" is "12.5"; null when no number. */
export function toWire(typed: string): string | null {
  const m = /^(\d*)(?:[.,](\d*))?$/.exec(typed.trim())
  if (!m || (!m[1] && !m[2])) return null
  return (m[1] || '0') + (m[2] ? `.${m[2]}` : '')
}

/** "2.0000" as a cashier types it: "2"; "1.5000": "1.5". */
export const plain = (decimal: string): string =>
  decimal.includes('.') ? decimal.replace(/\.?0+$/, '') : decimal

/** One more or one less of a quantity, null when nothing would be left. */
export function step(quantity: string, by: 1 | -1): string | null {
  const next = scaled(quantity, 4) + by * 10_000
  return next > 0 ? plain(unscaled(next, 4)) : null
}

/** What a customer would hand over: the amount due in cash, then the next round ones. */
export function nextNotes(cashDue: number): number[] {
  const round = [500, 2000, 5000, 10000].map((n) => Math.ceil(cashDue / n) * n)
  return [...new Set([cashDue, ...round])].sort((a, b) => a - b).slice(0, 4)
}

/** Canadian notes and coins, in cents. */
export const NOTES = [10000, 5000, 2000, 1000, 500]
export const DENOMINATIONS = [...NOTES, 200, 100, 25, 10, 5]

/** "3*620004": three of it. Only digits and a decimal before the star. */
export function parseEntry(text: string): { quantity: string; code: string } {
  const m = /^(\d{1,7}(?:[.,]\d{1,4})?)\*(.*)$/.exec(text.trim())
  return m
    ? { quantity: toWire(m[1]) ?? '1', code: m[2].trim() }
    : { quantity: '1', code: text.trim() }
}

/** Whole days from one calendar date (YYYY-MM-DD) to another. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
