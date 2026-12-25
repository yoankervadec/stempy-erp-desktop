import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Reasons, Unreadable } from './cartPanes'
import { DENOMINATIONS, fromCents, isAmount, NOTES, plain, toCents, toWire } from './cents'
import { useFrame } from './frameContext'
import { NumberButton, NumberField, NumberPad } from './NumberPad'
import { BarInput, Big, Figure, Foot, PaneFrame, Tile } from './parts'
import { PrintOutcome } from './payPanes'
import { matches } from './search'
import { useReason, useTenderTypes } from './setup'
import { Sheet, type SheetRow } from './Sheet'
import type { PosText } from './texts'
import { NO_COUNT, useTill, type CountEntry, type PosPermission } from './tillContext'
import type { ApiRequest } from '../../../src/shared/bridge'
import {
  productLines,
  type Approval,
  type Count,
  type Drawer,
  type MoveKind,
  type Movement,
  type Report
} from './types'
import classes from './Till.module.css'
import { useTestPrinter } from './useTestPrinter'
import { once, posCall } from './wire'

/** The till is closed: nothing sells before it is opened. */
export function ClosedPane(): React.JSX.Element {
  const { can, open, drawer, signOut, slips, report } = useTill()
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
              posCall<Report>({ method: 'GET', path: '/pos/drawer/last-report' }).then((last) => {
                slips.clear()
                open({ name: 'report', report: last })
              }, report)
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
  const { setDrawer, setCount, home, slips, say, report } = useTill()
  const { t } = useFrame()
  return (openingFloat) => {
    slips
      .send<Drawer>({
        method: 'POST',
        path: '/pos/drawer/open',
        body: openingFloat ? { openingFloat } : {}
      })
      .then(({ body: d, trouble }) => {
        setDrawer(d)
        setCount(NO_COUNT)
        home()
        // Its warnings are the server's words: a drawer to open by hand.
        say([t('tillIsOpen'), ...d.warnings.map((w) => w.message), trouble ?? ''].join(' ').trim())
      }, report)
  }
}

const MOVES: Record<
  MoveKind,
  {
    name: PosText
    sign: 1 | -1 | 0
    route: string
    /** Has a reason of its own kind; the server posts to its account. */
    reason: boolean
    /** Needed to offer it; without one, a supervisor may approve it. */
    needs?: PosPermission
  }
> = {
  DROP: { name: 'drop', sign: -1, route: 'drops', reason: false, needs: 'pos.cash.drop' },
  PAID_IN: { name: 'paidIn', sign: 1, route: 'paid-ins', reason: true, needs: 'pos.cash.paidIn' },
  PAID_OUT: { name: 'paidOut', sign: -1, route: 'paid-outs', reason: true },
  NO_SALE: { name: 'noSale', sign: 0, route: 'no-sales', reason: true }
}

/** The drawer's day on the left; what may be done with it on the right. */
export function DrawerList({ move }: { move?: MoveKind }): React.JSX.Element | null {
  const { drawer, state, can, open, home, slips, say, report } = useTill()
  const { t, money, time } = useFrame()
  const [text, setText] = useState('')
  const testPrinter = useTestPrinter()
  const mayRead = can('pos.report.read')
  const { data, error } = useQuery({
    queryKey: ['pos', 'movements'],
    queryFn: async () =>
      (await posCall<{ data: Movement[] }>({ method: 'GET', path: '/pos/drawer/movements' })).data,
    staleTime: 0,
    gcTime: 0
  })
  const { session } = drawer
  if (!session) return null
  const moves = [...(data ?? [])].reverse().map((m): SheetRow => {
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
    if (productLines(state.cart).length > 0) return say(t('finishCartFirst'))
    open({ name: 'count', to: 'close' })
    if (!drawer.hasCashDrawer) return
    // Once, here: each kick is in the session's history.
    slips
      .send({ method: 'POST', path: '/pos/drawer/close/kick' })
      .then(({ trouble }) => trouble && say(trouble), report)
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
          {drawer.hasCashDrawer &&
            (Object.keys(MOVES) as MoveKind[]).map((kind) => {
              const { name, needs } = MOVES[kind]
              if (needs && !can(needs)) return null
              return (
                <Tile
                  key={kind}
                  label={t(name)}
                  onClick={() => open({ name: 'drawer', move: kind })}
                />
              )
            })}
          {mayRead && (
            <Tile
              label={t('xReport')}
              value={t('soFar')}
              onClick={() =>
                posCall<Report>({ method: 'GET', path: '/pos/drawer/x-report' }).then((x) => {
                  slips.clear()
                  open({ name: 'report', report: x })
                }, report)
              }
            />
          )}
          <Tile label={t('testPrinter')} onClick={testPrinter.action.onClick} />
          {can('pos.session.close') && <Tile danger label={t('closeTill')} onClick={close} />}
        </div>
        {error && <Unreadable error={error} />}
        <PrintOutcome state={slips.state} />
      </Sheet>
      {testPrinter.dialog}
    </>
  )
}

/** One movement: how much or why, and a note. */
function MovePane({ kind }: { kind: MoveKind }): React.JSX.Element {
  const { attempt, back, slips, say } = useTill()
  const { t, money } = useFrame()
  const noSale = kind === 'NO_SALE'
  const { route, reason: hasReason } = MOVES[kind]
  const name = t(MOVES[kind].name)
  const [typed, setTyped] = useState('')
  const [note, setNote] = useState('')
  const [asking, setAsking] = useState<'amount' | 'note'>(noSale ? 'note' : 'amount')
  const [pad, setPad] = useState(false)
  const [reason, setReason] = useReason(kind)
  // One movement however often it is sent: a retry, or again with an approval.
  const [key] = useState(() => crypto.randomUUID())
  const [sent, setSent] = useState(false)
  const amount = toWire(typed)
  const ready =
    !sent && (!hasReason || reason !== null) && (noSale || (amount !== null && toCents(amount) > 0))
  const type = (v: string): void => {
    if (isAmount(v)) setTyped(v)
  }
  const go = (): void => {
    if (!ready) return
    const body = {
      ...(!noSale && { amount }),
      ...(hasReason && { reasonCode: reason }),
      ...(note.trim() && { note: note.trim() })
    }
    setSent(true)
    const request = (approval?: Approval): ApiRequest =>
      once(
        {
          method: 'POST',
          path: `/pos/drawer/${route}`,
          body: { ...body, ...(approval && { approval }) }
        },
        key
      )
    attempt(
      amount && !noSale ? `${name} ${money(amount)}` : name,
      // Its slip again: the same movement, never the approver's PIN kept for it.
      (approval) =>
        slips.send<Movement>(request(approval), request()).finally(() => setSent(false)),
      ({ trouble }) => {
        back()
        say(`${t('recorded')} ${trouble ?? ''}`.trim())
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
            onClick={() => {
              setAsking('amount')
              setPad(true)
            }}
          />
          <Tile
            label={t('note')}
            value={note || '-'}
            active={asking === 'note'}
            onClick={() => setAsking('note')}
          />
        </div>
      )}
      {hasReason && <Reasons kind={kind} value={reason} onChange={setReason} />}
      {pad && (
        <NumberPad
          title={t('amount')}
          detail={name}
          kind="amount"
          positive
          value={typed}
          onDone={(v) => {
            setTyped(v)
            setPad(false)
          }}
          onClose={() => setPad(false)}
        />
      )}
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

/** Where a report shown is read again, with its print. */
const PRINTED = { X: '/pos/drawer/x-report', Z: '/pos/drawer/last-report' }

/** Closes on what was counted, prints the report and shows it. */
function useCloseTill(): (closingFloat: string | null) => void {
  const { drawer, count, setCount, setDrawer, store, home, open, slips, say, report } = useTill()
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
    slips
      .send<Report>(
        {
          method: 'POST',
          path: '/pos/drawer/close',
          body: { counts, ...(closingFloat !== null && { closingFloat }) }
        },
        { method: 'GET', path: PRINTED.Z }
      )
      .then(({ body: z }) => {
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
  const [pad, setPad] = useState(false)
  const index = Math.max(0, keys.indexOf(at))
  const key = keys[index] ?? ''
  const pieces = /^\d+$/.test(key)
  const cash = cashOf(count)
  const difference = cash - toCents(drawer.lastClosingFloat)
  const nameOf = (k: string): string =>
    k === 'cash' ? cashName : (others.find((x) => `t${x.id}` === k)?.name ?? '')

  const go = (next: string | undefined): void => {
    if (next) setAt(next)
  }
  const put = (v: string): void => setCount({ whole, values: { ...values, [key]: v } })
  const type = (v: string): void => {
    if (pieces ? /^\d{0,4}$/.test(v) : isAmount(v)) put(v)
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
        onTap={(k) => {
          go(k)
          setPad(true)
        }}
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
        {key && (
          <NumberButton label={label} shown={values[key] || '-'} onClick={() => setPad(true)} />
        )}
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
      {pad && key && (
        // One row after the other, as with Enter in the bar.
        <NumberPad
          key={`${key}-pad`}
          title={label}
          kind={pieces ? 'pieces' : 'amount'}
          blank
          value={values[key] ?? ''}
          action={index < keys.length - 1 ? t('nextOne') : undefined}
          onDone={(v) => {
            put(v)
            if (index < keys.length - 1) go(keys[index + 1])
            else setPad(false)
          }}
          onClose={() => setPad(false)}
        />
      )}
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
  const left = toWire(typed)
  const type = (v: string): void => {
    if (isAmount(v)) setTyped(v)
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
        <NumberField
          label={t('floatNext')}
          shown={money(left ?? '0')}
          kind="amount"
          value={typed}
          onDone={setTyped}
        />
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
  const { back, can, slips, report } = useTill()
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
        {can('pos.report.read') && (
          <Big
            disabled={slips.state.status === 'printing'}
            onClick={() =>
              void slips.send({ method: 'GET', path: PRINTED[r.report] }).catch(report)
            }
          >
            {t('print')}
          </Big>
        )}
        <PrintOutcome state={slips.state} />
        <h3 className={classes.heading}>{t('sales')}</h3>
        <Figure name={t('transactions')} value={String(r.sales.transactions)} />
        <Figure name={t('fromSales')} value={money(r.sales.total)} />
        <Figure name={t('returnsTotal')} value={money(r.sales.returns.total)} />
        {r.sales.priceAdjustments && (
          <Figure name={t('priceAdjustments')} value={money(r.sales.priceAdjustments.total)} />
        )}
        {r.sales.taxExempt && (
          <Figure name={t('taxExemptSales')} value={money(r.sales.taxExempt.total)} />
        )}
        {r.sales.onAccount && (
          <Figure name={t('onAccount')} value={money(r.sales.onAccount.total)} />
        )}
        {r.sales.accountPayments && (
          <Figure name={t('accountPayments')} value={money(r.sales.accountPayments.total)} />
        )}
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
