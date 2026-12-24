import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Reasons, Unreadable } from './cartPanes'
import { DENOMINATIONS, fromCents, isAmount, NOTES, plain, toCents, toWire } from './cents'
import { useFrame } from './frameContext'
import { BarInput, Big, Figure, Foot, Keys, PaneFrame, Tile } from './parts'
import { matches } from './search'
import { useReason, useTenderTypes } from './setup'
import { Sheet, type SheetRow } from './Sheet'
import type { PosText } from './texts'
import { NO_COUNT, useTill, type CountEntry } from './tillContext'
import type { Count, Drawer, MoveKind, Movement, Report } from './types'
import classes from './Till.module.css'
import { useTestPrinter } from './useTestPrinter'
import { once, posCall } from './wire'

/** The till is closed: nothing sells before it is opened. */
export function ClosedPane(): React.JSX.Element {
  const { can, open, drawer, signOut, report } = useTill()
  const { t } = useFrame()
  const testPrinter = useTestPrinter()
  const openTill = useOpenTill()
  const mayOpen = can('pos.session.open')
  return (
    <section className={classes.pane} aria-label={t('tillClosed')}>
      <div className={classes.paneBody}>
        <h2 className={classes.doneTitle}>{t('tillClosed')}</h2>
        <p className={classes.notice}>
          {t(
            !mayOpen ? 'openTillNotYou' : drawer.hasCashDrawer ? 'openTillHint' : 'openTillNoDrawer'
          )}
        </p>
        {can('pos.report.read') && (
          <Big
            onClick={() =>
              posCall<Report>({ method: 'GET', path: '/pos/drawer/last-report' }).then(
                (last) => open({ name: 'report', report: last }),
                report
              )
            }
          >
            {t('lastReport')}
          </Big>
        )}
        <Big onClick={testPrinter.action.onClick}>{t('testPrinter')}</Big>
        {!mayOpen && <Big onClick={signOut}>{t('switchCashier')}</Big>}
      </div>
      {mayOpen && (
        <footer className={classes.paneFooter}>
          <Big
            primary
            onClick={() =>
              drawer.hasCashDrawer ? open({ name: 'count', to: 'open' }) : openTill(null)
            }
          >
            {t('openTill')} <small>F9</small>
          </Big>
        </footer>
      )}
      {testPrinter.dialog}
    </section>
  )
}

function useOpenTill(): (openingFloat: Count | null) => void {
  const { setDrawer, setCount, home, say, report } = useTill()
  const { t } = useFrame()
  return (openingFloat) => {
    posCall<Drawer>({
      method: 'POST',
      path: '/pos/drawer/open',
      body: openingFloat ? { openingFloat } : {}
    }).then((d) => {
      setDrawer(d)
      setCount(NO_COUNT)
      home()
      // Its warnings are the server's words: a drawer to open by hand.
      say([t('tillIsOpen'), ...d.warnings.map((w) => w.message)].join(' '))
    }, report)
  }
}

/** Paid ins and outs are not offered yet: see the POS server asks, "Paid in and paid out". */
const MOVES: Record<MoveKind, { name: PosText; sign: 1 | -1 | 0 }> = {
  DROP: { name: 'drop', sign: -1 },
  PAID_IN: { name: 'paidIn', sign: 1 },
  PAID_OUT: { name: 'paidOut', sign: -1 },
  NO_SALE: { name: 'noSale', sign: 0 }
}

/** The drawer's day on the left; what may be done with it on the right. */
export function DrawerList({ move }: { move?: MoveKind }): React.JSX.Element | null {
  const { drawer, state, can, open, home, say, report } = useTill()
  const { t, money, time } = useFrame()
  const [text, setText] = useState('')
  const testPrinter = useTestPrinter()
  const mayRead = can('pos.report.read')
  // The day's movements come with the X report, for whoever may read it.
  const { data } = useQuery({
    queryKey: ['pos', 'xReport'],
    queryFn: () => posCall<Report>({ method: 'GET', path: '/pos/drawer/x-report' }),
    enabled: mayRead,
    staleTime: 0,
    gcTime: 0
  })
  const { session } = drawer
  if (!session) return null
  const moves = [...(data?.movements ?? [])].reverse().map((m): SheetRow => {
    const { name, sign } = MOVES[m.kind]
    return {
      key: String(m.id),
      lead: ['-', '', '+'][sign + 1],
      title: t(name),
      detail: [
        time(m.createdAt),
        m.employee.name,
        m.reasonCode,
        m.note,
        m.approvedBy && `${t('approvedTag')} : ${m.approvedBy.name}`
      ]
        .filter(Boolean)
        .join(' - '),
      end: sign === 0 ? '' : money(sign < 0 ? `-${m.amount}` : m.amount)
    }
  })
  const rows = [
    ...moves,
    {
      key: 'float',
      lead: '+',
      title: t('openingFloat'),
      detail: `${time(session.openedAt)} - ${session.openedBy.name}`,
      end: money(session.openingFloat)
    }
  ].filter((r) => matches(text, r.title, String(r.detail)))
  const table = {
    heading: t('drawerToday'),
    columns: ['', t('amount')] as [string, string],
    rows
  }
  if (move) return <Sheet title={t(MOVES[move].name)} {...table} side={<MovePane kind={move} />} />
  const close = (): void => {
    if (state.cart?.lines.length) return say(t('finishCartFirst'))
    open({ name: 'count', to: 'close' })
  }
  return (
    <>
      <BarInput
        label={t('searchDrawer')}
        value={text}
        onChange={setText}
        onClear={() => setText('')}
        onEnter={() => undefined}
      />
      <Sheet
        title={t('drawerAndReports')}
        {...table}
        footer={
          <Big primary onClick={home}>
            {t('backToSale')}
          </Big>
        }
      >
        <div className={classes.tiles2}>
          {drawer.hasCashDrawer && can('pos.cash.drop') && (
            <Tile label={t('drop')} onClick={() => open({ name: 'drawer', move: 'DROP' })} />
          )}
          {drawer.hasCashDrawer && (
            // Without the permission it stays: a supervisor may approve it.
            <Tile label={t('noSale')} onClick={() => open({ name: 'drawer', move: 'NO_SALE' })} />
          )}
          {mayRead && (
            <Tile
              label={t('xReport')}
              value={t('soFar')}
              onClick={() =>
                posCall<Report>({ method: 'GET', path: '/pos/drawer/x-report' }).then(
                  (x) => open({ name: 'report', report: x }),
                  report
                )
              }
            />
          )}
          <Tile label={t('testPrinter')} onClick={testPrinter.action.onClick} />
          {can('pos.session.close') && <Tile danger label={t('closeTill')} onClick={close} />}
        </div>
      </Sheet>
      {testPrinter.dialog}
    </>
  )
}

/** One movement: how much or why, and a note. */
function MovePane({ kind }: { kind: MoveKind }): React.JSX.Element {
  const { attempt, back, say } = useTill()
  const { t, money } = useFrame()
  const noSale = kind === 'NO_SALE'
  const name = t(MOVES[kind].name)
  const [typed, setTyped] = useState('')
  const [note, setNote] = useState('')
  const [asking, setAsking] = useState<'amount' | 'note'>(noSale ? 'note' : 'amount')
  const [reason, setReason] = useReason('NO_SALE')
  // One movement however often it is sent: a retry, or again with an approval.
  const [key] = useState(() => crypto.randomUUID())
  const [sent, setSent] = useState(false)
  const amount = toWire(typed)
  const ready = !sent && (noSale ? reason !== null : amount !== null && toCents(amount) > 0)
  const type = (v: string): void => {
    if (isAmount(v)) setTyped(v)
  }
  const go = (): void => {
    if (!ready) return
    const body = {
      ...(noSale ? { reasonCode: reason } : { amount }),
      ...(note.trim() && { note: note.trim() })
    }
    setSent(true)
    attempt(
      amount && !noSale ? `${name} ${money(amount)}` : name,
      (approval) =>
        posCall<Movement>(
          once(
            {
              method: 'POST',
              path: `/pos/drawer/${noSale ? 'no-sales' : 'drops'}`,
              body: { ...body, ...(approval && { approval }) }
            },
            key
          )
        ).finally(() => setSent(false)),
      () => {
        back()
        say(t('recorded'))
      }
    )
  }
  return (
    <PaneFrame
      title={name}
      footer={
        <Big primary disabled={!ready} onClick={go}>
          {name} {!noSale && amount && money(amount)}
        </Big>
      }
    >
      <BarInput
        key={asking}
        label={t(asking)}
        value={asking === 'amount' ? typed : note}
        onChange={asking === 'amount' ? type : setNote}
        onEnter={go}
      />
      {!noSale && (
        <div className={classes.tiles2}>
          <Tile
            label={t('amount')}
            value={amount ? money(amount) : '-'}
            active={asking === 'amount'}
            onClick={() => setAsking('amount')}
          />
          <Tile
            label={t('note')}
            value={note || '-'}
            active={asking === 'note'}
            onClick={() => setAsking('note')}
          />
        </div>
      )}
      {asking === 'amount' && <Keys value={typed} fresh={false} onChange={type} />}
      {noSale && <Reasons kind="NO_SALE" value={reason} onChange={setReason} />}
    </PaneFrame>
  )
}

const cashOf = ({ whole, values }: CountEntry): number =>
  whole
    ? toCents(values.cash ?? '')
    : DENOMINATIONS.reduce((sum, d) => sum + d * Number(values[d] || 0), 0)

/** Nothing typed is not the same as zero. */
const isCashCounted = ({ whole, values }: CountEntry): boolean =>
  whole ? !!values.cash : DENOMINATIONS.some((d) => values[d])

/** As the server keeps it: the pieces when they were counted. */
function cashCount({ whole, values }: CountEntry): Count {
  if (whole) return { amount: toWire(values.cash ?? '') ?? '0' }
  return {
    denominations: DENOMINATIONS.filter((d) => Number(values[d] || 0) > 0).map((d) => ({
      value: fromCents(d),
      count: Number(values[d])
    }))
  }
}

/** Closes on what was counted, and shows the report the server answers. */
function useCloseTill(): (closingFloat: string | null) => void {
  const { drawer, count, setCount, setDrawer, store, home, open, say, report } = useTill()
  const { t } = useFrame()
  const tenders = useTenderTypes().data ?? []
  return (closingFloat) => {
    const counts = tenders
      .filter((x) => x.isCounted && (x.kind !== 'CASH' || drawer.hasCashDrawer))
      .map((x) => ({
        tenderTypeId: x.id,
        ...(x.kind === 'CASH'
          ? cashCount(count)
          : { amount: toWire(count.values[`t${x.id}`] ?? '') ?? '0' })
      }))
    posCall<Report>({
      method: 'POST',
      path: '/pos/drawer/close',
      body: { counts, ...(closingFloat !== null && { closingFloat }) }
    }).then((z) => {
      setDrawer({
        ...drawer,
        session: null,
        lastClosingFloat: z.closingFloat ?? drawer.lastClosingFloat
      })
      setCount(NO_COUNT)
      // An empty open cart was voided with the closing.
      store.reload().catch(report)
      // Alone: leaving the report shows the closed till, not the count again.
      home()
      open({ name: 'report', report: z })
      say(t('tillIsClosed'))
    }, report)
  }
}

/**
 * Counting: the notes and coins, and at the closing the total of every other way to
 * pay, one after the other with Enter. At the closing nothing says what was expected:
 * that comes with the report, once it is closed.
 */
export function CountList({ to }: { to: 'open' | 'close' }): React.JSX.Element {
  const { drawer, count, setCount, open, say } = useTill()
  const { t, money } = useFrame()
  const openTill = useOpenTill()
  const closeTill = useCloseTill()
  const tenders = useTenderTypes()
  const { whole, values } = count
  const closing = to === 'close'
  const counted = (tenders.data ?? []).filter((x) => x.isCounted && x.kind !== 'CASH')
  const others = closing ? counted : []
  const cashName = tenders.data?.find((x) => x.kind === 'CASH')?.name ?? t('cash')
  const keys = [
    ...(!drawer.hasCashDrawer ? [] : whole ? ['cash'] : DENOMINATIONS.map(String)),
    ...others.map((x) => `t${x.id}`)
  ]
  const [at, setAt] = useState(keys[0] ?? '')
  /** The next key replaces what the row holds. */
  const [fresh, setFresh] = useState(true)
  const index = Math.max(0, keys.indexOf(at))
  const key = keys[index] ?? ''
  const pieces = /^\d+$/.test(key)
  const cash = cashOf(count)
  const difference = cash - toCents(drawer.lastClosingFloat)
  const nameOf = (k: string): string =>
    k === 'cash' ? cashName : (others.find((x) => `t${x.id}` === k)?.name ?? '')

  const go = (next: string | undefined): void => {
    if (!next) return
    setAt(next)
    setFresh(true)
  }
  const type = (v: string): void => {
    if (pieces ? !/^\d{0,4}$/.test(v) : !isAmount(v)) return
    setFresh(false)
    setCount({ whole, values: { ...values, [key]: v } })
  }
  const finish = (): void => {
    const cashMissing = drawer.hasCashDrawer && !isCashCounted(count)
    const missing = others.find((x) => !values[`t${x.id}`])
    if (cashMissing || missing) {
      go(cashMissing ? keys[0] : `t${missing?.id}`)
      return say(t('stillToCount', { name: cashMissing ? cashName : (missing?.name ?? '') }))
    }
    if (!closing) openTill(cashCount(count))
    else if (drawer.hasCashDrawer) open({ name: 'float' })
    else closeTill(null)
  }
  const enter = (): void => {
    if (index < keys.length - 1) return go(keys[index + 1])
    // The last Enter does not open or close the till by itself: the sum is read first.
    if (closing && drawer.hasCashDrawer) return finish()
    say(t(closing ? 'checkThenClose' : 'checkThenOpen'))
  }
  const coin = (d: number): string => money(fromCents(d)).replace(/[.,]00(?=\D*$)/, '')
  const rows = keys.map((k): SheetRow => {
    const v = values[k]
    if (/^\d+$/.test(k)) {
      const d = Number(k)
      return {
        key: k,
        title: coin(d),
        mid: v ? `x ${v}` : '-',
        end: v ? money(fromCents(d * Number(v))) : ''
      }
    }
    return {
      key: k,
      title: nameOf(k),
      detail: k === 'cash' ? t('whole') : undefined,
      end: v ? money(toWire(v) ?? '0') : '-'
    }
  })
  const label = pieces
    ? t(NOTES.includes(Number(key)) ? 'billsOf' : 'coinsOf', { value: coin(Number(key)) })
    : `${nameOf(key)} - ${t('total')}`
  return (
    <>
      <BarInput
        key={key}
        select
        label={label}
        value={values[key] ?? ''}
        onChange={type}
        onEnter={enter}
        onMove={(step) => go(keys[index + step])}
      />
      <Sheet
        low
        title={t(closing ? 'closeCount' : 'openTill')}
        heading={t('inDrawer')}
        columns={['', t('amount')]}
        rows={rows}
        at={key}
        onTap={go}
        footer={
          <Big primary disabled={closing && !tenders.data} onClick={finish}>
            {!closing
              ? `${t('openTill')} ${money(fromCents(cash))}`
              : t(drawer.hasCashDrawer ? 'nextFloat' : 'closeTill')}{' '}
            <small>F9</small>
          </Big>
        }
      >
        {closing && tenders.error && <Unreadable error={tenders.error} />}
        <p className={classes.notice}>
          {closing
            ? t('closeCountHint')
            : t('lastLeft', { amount: money(drawer.lastClosingFloat) })}
        </p>
        <Keys whole={pieces} value={values[key] ?? ''} fresh={fresh} onChange={type} />
        {drawer.hasCashDrawer && (
          <Big
            onClick={() => {
              setCount({ whole: !whole, values })
              go(whole ? String(DENOMINATIONS[0]) : 'cash')
            }}
          >
            {t(whole ? 'cashByPiece' : 'cashWhole')}
          </Big>
        )}
      </Sheet>
      {drawer.hasCashDrawer && (
        <Foot name={t('cashCounted')} value={money(fromCents(cash))}>
          {!closing && isCashCounted(count) && difference !== 0 && (
            <Figure name={t('againstLast')} value={money(fromCents(difference))} />
          )}
        </Foot>
      )}
    </>
  )
}

/** Counted: how much stays in the drawer for the next opening; the rest goes to the safe. */
export function FloatList(): React.JSX.Element | null {
  const { drawer, count, say } = useTill()
  const { t, money } = useFrame()
  const closeTill = useCloseTill()
  const tenders = useTenderTypes().data ?? []
  const cash = cashOf(count)
  const [typed, setTyped] = useState(() =>
    plain(fromCents(Math.min(toCents(drawer.session?.openingFloat ?? '0'), cash)))
  )
  const [fresh, setFresh] = useState(true)
  const left = toWire(typed)
  const type = (v: string): void => {
    if (!isAmount(v)) return
    setFresh(false)
    setTyped(v)
  }
  const counted = tenders.filter((x) => x.isCounted)
  return (
    <>
      <BarInput
        select
        label={t('floatLeft')}
        value={typed}
        onChange={type}
        // The closing is final: Enter alone does not do it.
        onEnter={() => say(t('checkThenClose'))}
      />
      <Sheet
        title={t('closeFloat')}
        heading={t('counted')}
        columns={['', t('amount')]}
        rows={counted.map((x) => ({
          key: String(x.id),
          title: x.name,
          end: money(
            x.kind === 'CASH' ? fromCents(cash) : (toWire(count.values[`t${x.id}`] ?? '') ?? '0')
          )
        }))}
        footer={
          <Big primary disabled={left === null} onClick={() => closeTill(left)}>
            {t('closeTill')} <small>F9</small>
          </Big>
        }
      >
        <div className={classes.due}>
          <span>{t('floatNext')}</span>
          <b>{money(left ?? '0')}</b>
        </div>
        <Keys value={typed} fresh={fresh} onChange={type} />
        <p className={classes.notice}>{t('closeFinal')}</p>
      </Sheet>
      <Foot name={t('toSafe')} value={money(fromCents(Math.max(0, cash - toCents(left ?? '0'))))}>
        <Figure name={t('cashCounted')} value={money(fromCents(cash))} />
        <Figure name={t('floatLeft')} value={money(left ?? '0')} />
      </Foot>
    </>
  )
}

/** X so far, or Z once closed: expected, counted and the difference, by way to pay. */
export function ReportList({ report: r }: { report: Report }): React.JSX.Element {
  const { back } = useTill()
  const { t, money, time } = useFrame()
  const closed = r.report === 'Z'
  const title = t(closed ? 'zReport' : 'xReport')
  const off = (x: Report['tenders'][number]): boolean => toCents(x.overShort ?? '0') !== 0
  return (
    <>
      <BarInput
        label={title}
        value=""
        placeholder={t('enterToGoOn')}
        onChange={() => undefined}
        onEnter={back}
      />
      <Sheet
        title={title}
        heading={`${title} - ${r.sessionNo}`}
        columns={closed ? [t('counted'), t('overShort')] : ['', t('expected')]}
        rows={r.tenders.map((x) => ({
          key: String(x.tenderTypeId),
          title: x.name,
          detail: closed ? `${t('expected')} ${money(x.expected)}` : undefined,
          mid: closed && x.counted !== null ? money(x.counted) : '',
          end: !closed
            ? money(x.expected)
            : x.overShort === null
              ? t('notCounted')
              : off(x)
                ? money(x.overShort)
                : '-',
          off: off(x)
        }))}
        footer={
          <Big primary onClick={back}>
            {t('done')}
          </Big>
        }
      >
        <h3 className={classes.heading}>{t('sales')}</h3>
        <Figure name={t('transactions')} value={String(r.sales.transactions)} />
        <Figure name={t('fromSales')} value={money(r.sales.total)} />
        <Figure name={t('returnsTotal')} value={money(r.sales.returns.total)} />
        <h3 className={classes.heading}>{t('cash')}</h3>
        <Figure name={t('openingFloat')} value={money(r.openingFloat)} />
        <Figure name={t('paidIn')} value={money(r.totals.paidInTotal)} />
        <Figure name={t('paidOut')} value={money(`-${r.totals.paidOutTotal}`)} />
        <Figure name={t('drop')} value={money(`-${r.totals.dropTotal}`)} />
        <Figure name={t('noSale')} value={String(r.totals.noSales)} />
        {closed && r.closingFloat !== null && (
          <>
            <h3 className={classes.heading}>{t('closing')}</h3>
            <Figure name={t('floatLeft')} value={money(r.closingFloat)} />
            <Figure name={t('toSafe')} value={money(r.cashToSafe ?? '0')} />
          </>
        )}
        <p className={classes.dim}>
          {t('opened')} : {time(r.openedAt)}, {r.openedBy.name}
          {r.closedAt && r.closedBy && (
            <>
              <br />
              {t('closing')} : {time(r.closedAt)}, {r.closedBy.name}
            </>
          )}
        </p>
      </Sheet>
      <Foot
        name={t(closed ? 'cashOverShort' : 'cashExpected')}
        value={money((closed ? r.cashOverShort : r.cashExpected) ?? '0')}
      />
    </>
  )
}
