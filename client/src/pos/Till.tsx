import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { PosSessionInfo } from '../../../src/shared/bridge'
import { CartLines } from './CartLines'
import { CartStore } from './cartStore'
import { useCatalog } from './catalog'
import { Frame } from './Frame'
import { useFrame } from './frameContext'
import { isAmount } from './cents'
import {
  AdjustList,
  CustomerList,
  CustomerProfile,
  FindList,
  PostVoidList,
  ProductList,
  ReceiptList,
  SalesStaffList
} from './lists'
import {
  DiscountPane,
  HomePane,
  LinePane,
  NotePane,
  PastPricePane,
  PricePane,
  QuantityPad,
  TaxPane,
  VoidPane
} from './cartPanes'
import { DonePane, PayPane } from './payPanes'
import { ScanBox } from './ScanBox'
import { usePosPermissions, useSetupReady } from './setup'
import { StaffPin } from './StaffPin'
import { usePosText } from './texts'
import {
  fixedQuantity,
  heldByPayment,
  heldCart,
  isForClosed,
  isList,
  isTillList,
  NO_COUNT,
  onTerminal,
  TillContext,
  useTill,
  type ApprovalRequest,
  type CountEntry,
  type ListPane,
  type Pane,
  type Till as TillValue
} from './tillContext'
import { ClosedPane, CountList, DrawerList, FloatList, ReportList } from './tillPanes'
import { Totals } from './Totals'
import { productLines, type Approval, type Drawer } from './types'
import classes from './Till.module.css'
import { usePrinting, useSlips } from './usePrinting'
import { hasCode, isApproverRefused, messageOf, posCall, wantsApproval } from './wire'

/**
 * The till, a cashier signed in: the cart on the left, what may be done with it on the
 * right. The cart and the drawer live on the server; this shows its answers and sends
 * the changes. A pane opens on the right or, for a table, in the cart's place; Escape
 * goes one back.
 */
export function Till({
  info,
  drawer: opened,
  onSignOut,
  onExit
}: {
  info: PosSessionInfo
  drawer: Drawer
  onSignOut: () => void
  onExit: () => void
}): React.JSX.Element {
  const t = usePosText()
  const queryClient = useQueryClient()
  const [drawer, setDrawer] = useState(opened)
  const [panes, setPanes] = useState<(Pane | ListPane)[]>([])
  const [approving, setApproving] = useState<ApprovalRequest | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  /** The line whose quantity is asked. */
  const [asking, setAsking] = useState<number | null>(null)
  const [count, setCount] = useState<CountEntry>(NO_COUNT)
  const [store] = useState(() => new CartStore(posCall))
  const state = useSyncExternalStore(store.subscribe, store.getState)
  const permissions = usePosPermissions(info.employee.id).data
  useSetupReady()
  const scan = useRef<HTMLInputElement>(null)
  const say = setNotice

  const report = useCallback(
    (error: unknown): void => {
      setNotice(messageOf(error))
      if (hasCode(error, 'PAYMENT_PENDING')) setPanes([{ name: 'pay' }])
      // Closed or opened meanwhile (an earlier try, the back office): show it as it is.
      if (!hasCode(error, 'NO_OPEN_SESSION', 'SESSION_ALREADY_OPEN')) return
      posCall<Drawer>({ method: 'GET', path: '/pos/drawer' })
        .then((d) => {
          setDrawer(d)
          setPanes([])
        })
        .catch((e: unknown) => setNotice(messageOf(e)))
    },
    [setNotice]
  )
  const catalog = useCatalog(info.companyId, report)
  const attempt = useCallback<TillValue['attempt']>(
    (title, send, done, refused) => {
      send().then(done, (error: unknown) => {
        if (!wantsApproval(error)) return refused?.(error) ? undefined : report(error)
        setNotice(null)
        setApproving({
          title,
          details: detailsOf(error, t),
          submit: async (approval: Approval) => {
            const answer = await send(approval)
            setApproving(null)
            setNotice(t('approved'))
            done?.(answer)
          }
        })
      })
    },
    [report, t]
  )
  const print = usePrinting(attempt, report)
  const slips = useSlips(report)

  const hasSession = drawer.session !== null
  useEffect(() => {
    // The cart this register left open, whoever was at the till.
    if (!hasSession) return
    store
      .reload()
      .then(() => {
        // Left on the card terminal by a till that stopped: back to waiting for it.
        if (onTerminal(store.getState().checkout)) setPanes([{ name: 'pay' }])
      })
      .catch(report)
  }, [store, hasSession, report])

  const pane = panes[panes.length - 1] as Pane | ListPane | undefined
  const { cart, checkout } = state
  const held = heldCart(state)
  const waiting = !!onTerminal(checkout)
  const back = useCallback(() => {
    if (approving) return setApproving(null)
    if (waiting) return say(t('waitForTerminal'))
    setPanes((p) => (p.at(-1)?.name === 'done' ? p : p.slice(0, -1)))
  }, [approving, waiting, say, t])

  const till = useMemo<TillValue>(() => {
    const home = (): void => setPanes([])
    const open: TillValue['open'] = (next) => {
      if (!drawer.session && !isForClosed(next)) return say(t('openTillFirst'))
      // As the server: a cart with payments does not change until they are voided, nor
      // does a post-void or a payment on account, which may still be given up.
      const allowed = heldByPayment(checkout) ? ['pay', 'done'] : ['pay', 'done', 'void']
      if (held && !allowed.includes(next.name)) return say(t(held))
      setNotice(null)
      // What the last slip said is not about this one.
      if (next.name === 'drawer') slips.clear()
      setPanes((p) => [...p, next])
    }
    return {
      info,
      drawer,
      setDrawer,
      store,
      state,
      catalog,
      can: (permission) => !!permissions?.includes(permission),
      open,
      back,
      home,
      say,
      report,
      attempt,
      resolve: (code, quantity) => {
        if (held) {
          say(t(held))
          return true
        }
        const known = catalog.find(code)
        // Words are searched; anything else may be a code this copy does not know yet.
        if (!known && (/\s/.test(code) || !/\d/.test(code))) return false
        if (!known && /^\d{4,}-\d{6,}$/.test(code)) {
          open({ name: 'find', kind: 'receipt', text: code })
          return true
        }
        setNotice(null)
        // The sale goes on: what was open on a line or the customer is done with.
        setPanes((p) => (['line', 'profile'].includes(p.at(-1)?.name ?? '') ? [] : p))
        attempt(
          `${t('addToCart')} : ${known?.name ?? code}`,
          (approval) =>
            approval ? store.approveScans(approval) : store.scan(code, quantity, known?.name),
          () => setCursor(null)
        )
        return true
      },
      lineOf: (id) => productLines(state.cart).find((x) => x.id === id),
      askQuantity: (id) => {
        const line = productLines(state.cart).find((x) => x.id === id)
        if (!line) return
        if (held) return say(t(held))
        const fixed = fixedQuantity(line)
        if (fixed) return say(t(fixed))
        setAsking(id)
      },
      complete: () => {
        // Not an `attempt`: completing takes no approval, the payments before it do.
        store.post('complete', {}, { versioned: true, key: crypto.randomUUID() }).then(
          ({ cart: sold, checkout: paid }) => {
            setPanes([{ name: 'done', cart: sold, checkout: paid }])
            setCursor(null)
            print.original(sold.id)
            // What the next customer may buy, brought up to date between two of them.
            catalog.sync().catch(report)
          },
          (error: unknown) => {
            // The customer's balance moved since the payment (API_GUIDE 13s).
            if (hasCode(error, 'NO_CREDIT_ACCOUNT', 'CREDIT_LIMIT_EXCEEDED'))
              say(`${messageOf(error)} ${t('retakeOnAccount')}`)
            else report(error)
          }
        )
      },
      print,
      slips,
      count,
      setCount,
      signOut: () => {
        void queryClient.removeQueries({ queryKey: ['pos', 'permissions'] })
        onSignOut()
      }
    }
  }, [
    info,
    drawer,
    store,
    state,
    catalog,
    permissions,
    checkout,
    held,
    back,
    say,
    report,
    attempt,
    print,
    slips,
    count,
    queryClient,
    onSignOut,
    t
  ])

  /** The till itself is shown, or closed: no cart, no customer, no selling keys. */
  const atTill = !drawer.session || (!!pane && isTillList(pane))
  const lines = productLines(cart)

  function hold(): void {
    if (lines.length === 0) return
    if (held) return say(t(held))
    store
      .post('suspend', {}, { versioned: true })
      .then(() => {
        setPanes([])
        say(t('cartHeld'))
      })
      .catch(report)
  }

  function openLine(id: number): void {
    setCursor(id)
    if (held) return say(t(held))
    setPanes([{ name: 'line', id }])
  }

  function moveCursor(step: 1 | -1): void {
    const at = lines.findIndex((x) => x.id === cursor)
    const next = lines[at < 0 ? (step > 0 ? 0 : lines.length - 1) : at + step] ?? lines[at]
    if (!next) return
    setCursor(next.id)
    // The line open follows.
    if (pane?.name === 'line') setPanes([{ name: 'line', id: next.id }])
  }

  /** Who the cart is for, or the search when it is nobody yet or someone else. */
  const openCustomer = (): void =>
    till.open({ name: cart?.customerId && pane?.name !== 'profile' ? 'profile' : 'customer' })

  /** Enter with nothing typed: one step further into what is open. */
  function goOn(): void {
    if (pane?.name === 'profile') till.home()
    else if (pane?.name === 'line') till.askQuantity(pane.id)
    else if (cursor !== null && till.lineOf(cursor)) openLine(cursor)
  }

  const keys: Record<string, () => void> = {
    F1: () => till.open({ name: 'products' }),
    F2: openCustomer,
    F3: () => till.open({ name: 'find' }),
    F4: () => cursor !== null && !(pane && isList(pane)) && till.askQuantity(cursor),
    F6: () => lines.length > 0 && till.open({ name: 'discount' }),
    F8: hold
  }
  function onKey(key: string): boolean {
    if (!(key in keys)) return false
    // What a supervisor is looking at does not change under them.
    if (approving) return true
    if (!drawer.session) say(t('openTillFirst'))
    else if (!atTill && pane?.name !== 'done') keys[key]()
    return true
  }

  const customer = cart?._refs?.customerId
  const asked = asking === null ? undefined : till.lineOf(asking)
  const shown = `${panes.length}-${pane?.name ?? 'cart'}-${approving ? 'approval' : ''}-${hasSession}`

  return (
    <TillContext.Provider value={till}>
      <Frame
        bar={
          <>
            <span className={classes.topEnd}>
              {info.store.code} - {info.workstation.code}
            </span>
            <span>
              {info.employee.name} ({info.employee.employeeNo})
              {info.employee.posRole && ` - ${info.employee.posRole.name}`}
            </span>
            <button type="button" onClick={till.signOut}>
              {t('switchCashier')}
            </button>
            <button type="button" onClick={onExit}>
              {t('exit')}
            </button>
          </>
        }
        top={
          atTill ? (
            <>
              <Who label={t('till')} value={`${drawer.register.code} - ${drawer.register.name}`} />
              <Who label={t('session')} value={drawer.session?.sessionNo ?? t('tillClosed')} />
              {drawer.session && <Opened session={drawer.session} />}
            </>
          ) : (
            <button type="button" className={classes.who} onClick={openCustomer}>
              <span className={classes.dim}>{t('customer')} (F2)</span>
              <b>{cart?.customerId ? (customer?.subtitle ?? customer?.title) : t('walkIn')}</b>
            </button>
          )
        }
        scanRef={scan}
        scan={
          <ScanBox
            inputRef={scan}
            disabled={!drawer.session}
            onQuantity={(quantity) => {
              const line = till.lineOf(cursor ?? -1)
              const fixed = line && fixedQuantity(line)
              if (held) say(t(held))
              else if (fixed) say(t(fixed))
              else if (line) store.patchLine(line.id, { quantity }).catch(report)
            }}
            onMove={moveCursor}
            onOpen={goOn}
          />
        }
        totals={!atTill && <Totals />}
        shown={shown}
        notice={notice}
        onNoticeEnd={() => setNotice(null)}
        onBack={back}
        onKey={onKey}
        over={approving && <ApprovalPane request={approving} />}
        right={
          // Keyed: a pane opened again starts from the cart as it is now.
          pane && isList(pane) ? null : pane ? (
            <PaneBody key={`${panes.length}-${pane.name}`} pane={pane} />
          ) : !drawer.session ? (
            <ClosedPane />
          ) : (
            <HomePane onHold={hold} />
          )
        }
      >
        {pane && isList(pane) ? (
          <ListBody key={`${panes.length}-${pane.name}`} pane={pane} />
        ) : !drawer.session ? (
          <div className={classes.empty}>
            <p>{t('tillIsClosed')}</p>
          </div>
        ) : (
          <CartLines cursor={cursor} onOpen={openLine} />
        )}
        {asked && <QuantityPad line={asked} onClose={() => setAsking(null)} />}
      </Frame>
    </TillContext.Provider>
  )
}

/** "Asked: 20 %. Limit: 10 %." when the server gave the figures, else its message. */
function detailsOf(error: unknown, t: ReturnType<typeof usePosText>): string[] {
  const errors = (error as { problem?: { errors?: { message: string; params?: object }[] } })
    .problem?.errors
  // Without the permission there is nothing to add: the title says what is asked.
  return [
    ...new Set(
      (errors ?? []).map(({ message, params }) => {
        const { value, limit } = (params ?? {}) as { value?: string; limit?: string }
        return value !== undefined && limit !== undefined && isAmount(value)
          ? t('approvalLimit', { value, limit })
          : message
      })
    )
  ]
}

function Who({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className={classes.who}>
      <span className={classes.dim}>{label}</span>
      <b>{value}</b>
    </div>
  )
}

function Opened({ session }: { session: NonNullable<Drawer['session']> }): React.JSX.Element {
  const { t, time } = useFrame()
  return <Who label={t('opened')} value={`${time(session.openedAt)}, ${session.openedBy.name}`} />
}

/** A supervisor allows one thing at the cashier's till; the cashier stays signed in. */
function ApprovalPane({ request }: { request: ApprovalRequest }): React.JSX.Element {
  const { back, report } = useTill()
  const t = usePosText()
  return (
    <StaffPin
      title={t('approval')}
      idLabel={t('approverId')}
      action={t('approve')}
      onSubmit={async (employeeNo, pin) => {
        try {
          await request.submit({ employeeNo, pin })
          return null
        } catch (e) {
          if (isApproverRefused(e) || wantsApproval(e)) return messageOf(e)
          // Something else is wrong with it: no approval would help.
          back()
          report(e)
          return null
        }
      }}
    >
      <div className={classes.ask}>
        <b>{request.title}</b>
        {request.details.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
    </StaffPin>
  )
}

function PaneBody({ pane }: { pane: Pane }): React.JSX.Element | null {
  const { lineOf, state } = useTill()
  if ('id' in pane) {
    const line = lineOf(pane.id)
    if (!line) return null
    switch (pane.name) {
      case 'line':
        return <LinePane line={line} />
      case 'price':
        return <PricePane line={line} />
      case 'pastPrice':
        return <PastPricePane line={line} />
      case 'lineDiscount':
        return <DiscountPane line={line} />
    }
  }
  switch (pane.name) {
    case 'discount':
      return <DiscountPane />
    case 'note':
      return <NotePane value={state.cart?.note ?? ''} />
    case 'tax':
      return <TaxPane />
    case 'pay':
      return <PayPane />
    case 'void':
      return <VoidPane />
    case 'done':
      return <DonePane cart={pane.cart} checkout={pane.checkout} />
  }
}

function ListBody({ pane }: { pane: ListPane }): React.JSX.Element {
  switch (pane.name) {
    case 'products':
      return <ProductList pane={pane} />
    case 'customer':
      return <CustomerList paying={pane.paying} />
    case 'profile':
      return <CustomerProfile paying={pane.paying} />
    case 'staff':
      return <SalesStaffList />
    case 'find':
      return <FindList pane={pane} />
    case 'receipt':
      return <ReceiptList id={pane.id} />
    case 'postVoid':
      return <PostVoidList id={pane.id} />
    case 'adjust':
      return <AdjustList id={pane.id} />
    case 'drawer':
      return <DrawerList move={pane.move} />
    case 'count':
      return <CountList to={pane.to} />
    case 'float':
      return <FloatList />
    case 'report':
      return <ReportList report={pane.report} />
  }
}
