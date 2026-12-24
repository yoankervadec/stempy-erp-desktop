import { useMemo, useState } from 'react'
import { TENDERS, toCents, toNickel, totalsOf, type Bi, type Cart, type Tender } from './model'

/**
 * DRAFT. The drawer from its opening to its closing, in this window's memory: a
 * stand-in for the server's drawer sessions (API_GUIDE 13k), which does all of
 * these sums. Amounts in cents.
 */
export type MoveKind = 'drop' | 'paidIn' | 'paidOut' | 'noSale'

export interface Movement {
  no: number
  kind: MoveKind
  cents: number
  what?: Bi
  note?: string
  at: string
  by: string
  approvedBy?: string
}

export interface Session {
  no: number
  openedAt: string
  openedBy: string
  float: number
  movements: Movement[]
  /** What was taken, less what was given back. */
  takings: Partial<Record<Tender, number>>
  sales: number
  total: number
}

export interface Report {
  kind: 'X' | 'Z'
  session: Session
  at: string
  by: string
  /** `counted` only once closed. */
  tenders: { key: Tender; expected: number; counted?: number }[]
  /** Left for the next session, and what went to the safe. */
  left?: number
  safe?: number
}

/** Canadian notes and coins, in cents. */
export const NOTES = [10000, 5000, 2000, 1000, 500]
export const DENOMINATIONS = [...NOTES, 200, 100, 25, 10, 5]

/** What is counted at the closing: gift cards and credit are not in the drawer. */
const COUNTED: Tender[] = ['cash', 'debit', 'visa', 'mastercard', 'amex', 'cheque']
export const COUNTED_TENDERS = TENDERS.filter((t) => COUNTED.includes(t.key))

export const MOVES: Record<MoveKind, { name: Bi; sign: 1 | -1 | 0; reasons: Bi[] }> = {
  drop: { name: ['Cash drop', 'Dépôt au coffre'], sign: -1, reasons: [] },
  paidIn: {
    name: ['Paid in', "Entrée d'argent"],
    sign: 1,
    reasons: [
      ['Change from the bank', 'Monnaie de la banque'],
      ['Advance paid back', 'Avance remboursée']
    ]
  },
  paidOut: {
    name: ['Paid out', "Sortie d'argent"],
    sign: -1,
    reasons: [
      ['Store supplies', 'Fournitures'],
      ['Parking, gas', 'Stationnement, essence'],
      ['Meals', 'Repas'],
      ['Courier', 'Messagerie']
    ]
  },
  noSale: {
    name: ['Open the drawer', 'Ouvrir le tiroir'],
    sign: 0,
    reasons: [
      ['Make change', 'Faire de la monnaie'],
      ['Check the drawer', 'Vérifier le tiroir'],
      ['Receipt forgotten in it', 'Reçu oublié dedans'],
      ['Other', 'Autre']
    ]
  }
}

/** What was typed while counting: by note and coin, or the cash as one total. */
export interface Count {
  whole: boolean
  /** By cents for a denomination, by tender for the others. */
  values: Record<string, string>
}

const NO_COUNT: Count = { whole: false, values: {} }

export const cashOf = ({ whole, values }: Count): number =>
  whole
    ? toCents(values.cash ?? '')
    : DENOMINATIONS.reduce((sum, d) => sum + d * Number(values[d] ?? 0), 0)

/** Nothing typed is not the same as zero. */
export const isCashCounted = ({ whole, values }: Count): boolean =>
  whole ? !!values.cash : DENOMINATIONS.some((d) => values[d])

export const countedOf = (count: Count, key: Tender): number =>
  key === 'cash' ? cashOf(count) : toCents(count.values[key] ?? '')

export const sessionNo = (s: Session): string => `MTL-01-${s.no}`

export const sumOf = (s: Session, kind: MoveKind): number =>
  s.movements.reduce((sum, m) => sum + (m.kind === kind ? m.cents : 0), 0)

function reportOf(session: Session, by: string, closing?: { count: Count; left: number }): Report {
  const cash =
    session.float +
    (session.takings.cash ?? 0) +
    sumOf(session, 'paidIn') -
    sumOf(session, 'paidOut') -
    sumOf(session, 'drop')
  return {
    kind: closing ? 'Z' : 'X',
    session,
    at: now(),
    by,
    tenders: TENDERS.filter((t) => COUNTED.includes(t.key) || session.takings[t.key]).map((t) => ({
      key: t.key,
      expected: t.key === 'cash' ? cash : (session.takings[t.key] ?? 0),
      counted: closing && COUNTED.includes(t.key) ? countedOf(closing.count, t.key) : undefined
    })),
    left: closing?.left,
    safe: closing && cashOf(closing.count) - closing.left
  }
}

const now = (): string => new Date().toTimeString().slice(0, 5)

/** A morning already sold, so that the closing has something to compare with. */
const MORNING: Session = {
  no: 58,
  openedAt: '08:52',
  openedBy: 'Nadia Haddad',
  float: 20000,
  movements: [
    {
      no: 1,
      kind: 'paidOut',
      cents: 2495,
      what: ['Store supplies', 'Fournitures'],
      note: 'Quincaillerie St-Denis',
      at: '10:15',
      by: 'Nadia Haddad'
    },
    { no: 2, kind: 'drop', cents: 30000, at: '11:40', by: 'Julie Paquette' }
  ],
  takings: { cash: 68435, debit: 196240, visa: 331015, mastercard: 84510, cheque: 50000 },
  sales: 17,
  total: 730200
}

export interface Drawer {
  /** None: the till is closed and sells nothing. */
  session: Session | null
  /** What the last closing left in it: the float to find at the opening. */
  lastFloat: number
  lastReport: Report | null
  count: Count
  setCount: (count: Count) => void
  start: (by: string) => void
  /** Closes on what was counted; answers the closing report. */
  close: (left: number, by: string) => Report | null
  xReport: (by: string) => Report | null
  record: (move: Omit<Movement, 'no' | 'at'>) => void
  sold: (cart: Cart) => void
}

export function useDrawer(): Drawer {
  const [session, setSession] = useState<Session | null>(MORNING)
  const [lastNo, setLastNo] = useState(MORNING.no)
  const [lastFloat, setLastFloat] = useState(MORNING.float)
  const [lastReport, setLastReport] = useState<Report | null>(null)
  const [count, setCount] = useState<Count>(NO_COUNT)
  return useMemo<Drawer>(
    () => ({
      session,
      lastFloat,
      lastReport,
      count,
      setCount,
      start: (by) => {
        setSession({
          no: lastNo + 1,
          openedAt: now(),
          openedBy: by,
          float: cashOf(count),
          movements: [],
          takings: {},
          sales: 0,
          total: 0
        })
        setLastNo(lastNo + 1)
        setCount(NO_COUNT)
      },
      close: (left, by) => {
        if (!session) return null
        const report = reportOf(session, by, { count, left })
        setLastReport(report)
        setLastFloat(left)
        setSession(null)
        setCount(NO_COUNT)
        return report
      },
      xReport: (by) => session && reportOf(session, by),
      // Whatever changes the drawer ends a count begun before it.
      record: (move) => {
        setCount(NO_COUNT)
        setSession(
          (s) =>
            s && {
              ...s,
              movements: [...s.movements, { ...move, no: s.movements.length + 1, at: now() }]
            }
        )
      },
      sold: (cart) => {
        setCount(NO_COUNT)
        setSession((s) => {
          if (!s) return s
          const takings = { ...s.takings }
          for (const p of cart.payments) {
            const cents =
              p.tender === 'cash' ? Math.sign(p.amount) * toNickel(Math.abs(p.amount)) : p.amount
            takings[p.tender] = (takings[p.tender] ?? 0) + cents
          }
          return { ...s, takings, sales: s.sales + 1, total: s.total + totalsOf(cart).total }
        })
      }
    }),
    [session, lastNo, lastFloat, lastReport, count]
  )
}
