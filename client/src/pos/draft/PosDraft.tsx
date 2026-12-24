import { useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Language } from '../../api/types'
import { locale } from '../../platform/i18n'
import { useLanguage } from '../../platform/meta'
import shell from '../../shell/AppLayout.module.css'
import { ErrorBoundary } from '../../shell/ErrorBoundary'
import { FulfilmentPane, GiftPane, HomePane, StaffPane, TaxPane } from './cartPanes'
import { CustomerForm } from './CustomerForm'
import { newEntry } from './customers'
import { CartLines } from './CartLines'
import { BatchList, CustomerList, FindList, ProductList, ReceiptList, StockList } from './lists'
import { ApprovalPane, VoidPane } from './approvalPanes'
import { sessionNo, useDrawer } from './drawer'
import { DiscountPane, LinePane, LineTaxPane, NotePane, PricePane } from './linePanes'
import {
  CUSTOMERS,
  defaultSource,
  emptyCart,
  FOUND,
  isChanged,
  isOrder,
  lineTotal,
  MODES,
  newLine,
  pick,
  productOf,
  PRODUCTS,
  siteOf,
  totalsOf,
  type Bi,
  type Cart,
  type Found,
  type Line,
  type Mode
} from './model'
import { Big } from './parts'
import { DonePane, PayPane } from './payPanes'
import { ScanBox } from './ScanBox'
import { CASHIERS, rightOf } from './permissions'
import {
  isForClosed,
  isList,
  isTillList,
  TillContext,
  useTill,
  type ListPane,
  type Pane,
  type Till
} from './till'
import { CashierPane, ClosedPane, CountList, DrawerList, FloatList, ReportList } from './tillPanes'
import classes from '../Till.module.css'

interface Notice {
  message: Bi
  /** The cart as it was: offers Undo. */
  undo?: Cart
}

/**
 * DRAFT of the POS sale screen, on sample data (model.ts): the layout and how it
 * works, nothing of the server. The cart stays on the left at all times; every
 * action opens in the right side, never over the cart, and Escape goes one back.
 * A stored order loads its lines back into the same cart.
 */
export function PosDraft(): React.JSX.Element {
  const navigate = useNavigate()
  const userLanguage = useLanguage()
  // The draft's own switch, to see both languages: French labels are the longer ones.
  const [language, setLanguage] = useState<Language>(userLanguage)
  const [cart, setCart] = useState<Cart>(emptyCart)
  const [panes, setPanes] = useState<(Pane | ListPane)[]>([])
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null)
  const [rightSlot, setRightSlot] = useState<HTMLElement | null>(null)
  const [footSlot, setFootSlot] = useState<HTMLElement | null>(null)
  const [cashier, setCashier] = useState(CASHIERS[0])
  const drawer = useDrawer()
  const [customers, setCustomers] = useState(CUSTOMERS)
  const [entry, setEntry] = useState(newEntry)
  const { session } = drawer
  const [held, setHeld] = useState<Found[]>(() => FOUND.filter((f) => f.kind === 'held'))
  const [cursor, setCursor] = useState<number | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const scan = useRef<HTMLInputElement>(null)
  const right = useRef<HTMLElement>(null)
  const pane = panes[panes.length - 1]
  const totals = totalsOf(cart)
  const order = isOrder(cart)
  const approving = pane?.name === 'approval'
  const paying = cart.payments.length > 0
  /** The till itself is shown, or closed: no cart, no customer, no selling keys. */
  const atTill = !session || (!!pane && isTillList(pane))

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 7000)
    return () => clearTimeout(timer)
  }, [notice])

  const till = useMemo<Till>(() => {
    const money = new Intl.NumberFormat(locale(language), { style: 'currency', currency: 'CAD' })
    const day = new Intl.DateTimeFormat(locale(language), {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC'
    })
    const say = (message: Bi): void => setNotice({ message })
    const locked: Bi = ['Void the payments first.', "Annulez d'abord les paiements."]
    const closed: Bi = ['Open the till first.', "Ouvrez d'abord la caisse."]
    const ordered: Bi = [
      'Goods from another site need an order: the cart is now a pickup order.',
      "Des articles d'un autre site demandent une commande : le panier est maintenant une commande à ramasser."
    ]
    /** Goods that are not in this store today cannot be cash and carry. */
    const needsOrder = (source: string, arrives?: string): boolean =>
      cart.mode === 'now' && (!siteOf(source).here || !!arrives)
    const add: Till['add'] = (product, qty, from) => {
      if (cart.payments.length > 0) {
        say(locked)
        return false
      }
      if (cart.handingOver) {
        say([
          'Go back to the whole order to add something.',
          'Revenez à la commande entière pour ajouter un article.'
        ])
        return false
      }
      const order = !!from && needsOrder(from.source, from.arrives)
      const mode = order ? 'pickup' : cart.mode
      const same = cart.lines.find(
        (x) =>
          x.no === product.no &&
          !x.stage &&
          !x.returnOf &&
          !x.discount &&
          x.price === product.price &&
          (!from || (x.source === from.source && x.arrives === from.arrives))
      )
      const line: Line = same
        ? { ...same, qty: same.qty + qty }
        : { ...newLine(product, qty, mode), ...from }
      setNotice(order ? { message: ordered } : null)
      setCart((c) => ({
        ...c,
        mode,
        lines: same ? c.lines.map((x) => (x.id === same.id ? line : x)) : [...c.lines, line]
      }))
      setCursor(line.id)
      return true
    }
    const load: Till['load'] = (next) => {
      setNotice(null)
      setCart(next)
      setHeld((h) => h.filter((f) => f.cart !== next))
      setPanes([])
      setCursor(null)
    }
    const open: Till['open'] = (next, keep) => {
      if (!session && !isForClosed(next)) return say(closed)
      // As the server: a cart with payments does not change until they are voided.
      const allowed = next.name === 'pay' || next.name === 'approval'
      if (cart.payments.length > 0 && !allowed) return say(locked)
      setNotice((n) => (n?.undo ? n : null))
      setPanes((p) => {
        const under = p.at(-1)
        const kept =
          keep && under ? [...p.slice(0, -1), { ...under, ...keep } as Pane | ListPane] : p
        return [...kept, next]
      })
    }
    const ask: Till['ask'] = (request, keep) => {
      open({ name: 'approval', request }, keep)
      setNotice(null)
    }
    const can: Till['can'] = (permission) => rightOf(cashier, permission)
    return {
      cart,
      barSlot,
      rightSlot,
      footSlot,
      add,
      load,
      open,
      ask,
      customers,
      entry,
      setEntry,
      pickCustomer: (customer, created) => {
        if (created) setCustomers((all) => [...all, customer])
        setEntry(newEntry())
        setCart((c) => ({ ...c, customer, address: customer.address, touched: true }))
        setPanes((p) =>
          p.slice(
            0,
            Math.max(
              0,
              p.findIndex((x) => x.name === 'customer')
            )
          )
        )
        setNotice(
          created
            ? {
                message: [
                  `${customer.name} is customer ${customer.no}.`,
                  `${customer.name} est le client ${customer.no}.`
                ]
              }
            : null
        )
      },
      cashier,
      can,
      drawer,
      signIn: (next) => {
        setCashier(next)
        setPanes([])
        say([`${next.name} is signed in.`, `${next.name} : session ouverte.`])
      },
      allow: (permission, asked, run, keep) => {
        const right = can(permission)
        if (right === 'yes') run()
        else if (right === 'ask') ask({ asks: [asked], onApproved: (by) => run(by.name) }, keep)
      },
      openTill: () => {
        drawer.start(cashier.name)
        setPanes([])
        say(['The till is open.', 'La caisse est ouverte.'])
      },
      closeTill: (left) => {
        const report = drawer.close(left, cashier.name)
        if (!report) return
        setCart(emptyCart())
        setCursor(null)
        setPanes([{ name: 'report', report }])
        say(['The till is closed.', 'La caisse est fermée.'])
      },
      record: (move) => {
        drawer.record({ ...move, by: cashier.name })
        say(['Recorded. The drawer is open.', 'Enregistré. Le tiroir est ouvert.'])
      },
      approve: (by, request) => {
        setPanes((p) => p.slice(0, -1))
        request.onApproved(by)
        say([`Approved by ${by.name}.`, `Approuvé par ${by.name}.`])
      },
      payWith: (approved) => setPanes((p) => [...p.slice(0, -1), { name: 'pay', approved }]),
      setSource: (id, source, arrives) => {
        const line = cart.lines.find((x) => x.id === id)
        const order = !line?.returnOf && needsOrder(source, arrives)
        setNotice(order ? { message: ordered } : null)
        setCart((c) => ({
          ...c,
          touched: true,
          mode: order ? 'pickup' : c.mode,
          lines: c.lines.map((x) =>
            x.id === id
              ? { ...x, source, arrives, now: siteOf(source).here && !arrives ? x.now : false }
              : x
          )
        }))
      },
      resolve: (code, qty) => {
        if (!session) {
          say(closed)
          return true
        }
        const product = PRODUCTS.find((p) => p.barcode === code || p.no === code.toUpperCase())
        if (product) {
          if (add(product, qty)) setPanes([])
          return true
        }
        const found = [...FOUND.filter((f) => f.kind !== 'held'), ...held].find(
          (f) => f.no === code.toUpperCase()
        )
        if (!found) return false
        if (found.kind === 'receipt') open({ name: 'receipt', no: found.no })
        else if (cart.lines.length > 0) open({ name: 'find', kind: found.kind, text: found.no })
        else load(found.cart)
        return true
      },
      // Any change ends an Undo on offer: it would take that change away too.
      patch: (change) => {
        setNotice(null)
        setCart((c) => ({
          ...c,
          ...change,
          touched: c.touched || !('payments' in change || 'handingOver' in change)
        }))
      },
      patchLine: (id, change) => {
        setNotice(null)
        setCart((c) => ({
          ...c,
          touched: true,
          lines: c.lines.map((x) => (x.id === id ? { ...x, ...change } : x))
        }))
      },
      removeLine: (id) => {
        setNotice({ message: ['Line removed.', 'Ligne retirée.'], undo: cart })
        setCart((c) => ({
          ...c,
          lines: c.lines.flatMap((x) =>
            x.id !== id ? [x] : x.stage ? [{ ...x, cancelled: true }] : []
          )
        }))
        setPanes([])
      },
      back: () => setPanes((p) => p.slice(0, -1)),
      home: () => setPanes([]),
      say,
      l: (en, fr) => (language === 'en' ? en : fr),
      tr: (text) => pick(text, language),
      money: (cents) => money.format(cents / 100),
      date: (iso) => day.format(new Date(`${iso}T00:00:00Z`))
    }
  }, [
    cart,
    held,
    language,
    barSlot,
    rightSlot,
    footSlot,
    cashier,
    drawer,
    session,
    customers,
    entry
  ])
  const { l, tr, money, open, say, patch } = till

  function openLine(id: number): void {
    if (paying) return open({ name: 'line', id })
    setCursor(id)
    setPanes([{ name: 'line', id }])
  }

  function setMode(mode: Mode): void {
    if (mode === cart.mode) {
      if (mode !== 'now') open({ name: 'fulfilment' })
      return
    }
    if (paying) return say(['Void the payments first.', "Annulez d'abord les paiements."])
    const resource = (x: Line): Line => {
      if (x.stage || x.returnOf) return x
      if (mode === 'now') return { ...x, now: undefined, arrives: undefined, source: 'MTL' }
      if (x.arrives) return x
      const enough = (productOf(x.no).stock[x.source] ?? 0) >= x.qty
      return enough ? x : { ...x, source: defaultSource(productOf(x.no), x.qty, mode) }
    }
    patch({
      mode,
      address: cart.address || (cart.customer?.address ?? ''),
      handingOver: false,
      lines: cart.lines.map(resource)
    })
    setPanes([])
  }

  function clear(message: Bi): void {
    setNotice({ message, undo: cart })
    setCart(emptyCart())
    setEntry(newEntry())
    setPanes([])
    setCursor(null)
    scan.current?.focus()
  }

  function hold(): void {
    if (cart.lines.length === 0 || cart.order) return
    if (paying) return say(['Void the payments first.', "Annulez d'abord les paiements."])
    const at = new Date().toTimeString().slice(0, 5)
    setHeld((h) => [
      ...h,
      {
        no: `#${15 + h.length}`,
        kind: 'held',
        date: '2026-12-23',
        status: [`Held ${at}`, `En attente ${at}`],
        cart
      }
    ])
    clear(['Cart on hold. Find it again with F3.', 'Panier en attente. Retrouvez-le avec F3.'])
    setNotice((n) => n && { message: n.message })
  }

  function pay(): void {
    if (cart.lines.length === 0 || pane?.name === 'pay' || pane?.name === 'done') return
    if (order && !cart.customer) {
      open({ name: 'customer' })
      return say(['An order needs a customer.', 'Une commande demande un client.'])
    }
    if (order && cart.mode === 'delivery' && !cart.address.trim()) {
      open({ name: 'fulfilment' })
      return say(['A delivery needs an address.', 'Une livraison demande une adresse.'])
    }
    setNotice(null)
    setPanes([{ name: 'pay' }])
  }

  function complete(title: Bi, change: number): void {
    drawer.sold(cart)
    setCart(emptyCart())
    setCursor(null)
    setPanes([{ name: 'done', title, change }])
  }

  function moveCursor(step: 1 | -1): void {
    const at = cart.lines.findIndex((x) => x.id === cursor)
    const next =
      cart.lines[at < 0 ? (step > 0 ? 0 : cart.lines.length - 1) : at + step] ?? cart.lines[at]
    if (next) setCursor(next.id)
  }

  /** F9 is the green button, whatever it says now. */
  function go(): void {
    right.current?.querySelector<HTMLButtonElement>('footer [data-primary]:not(:disabled)')?.click()
  }

  /** One place to type: the input bar takes the focus back whenever nothing else has it. */
  const focusBar = useCallback((): void => {
    if (document.activeElement instanceof HTMLInputElement) return
    const asked = barSlot?.querySelector('input')
    ;(asked ?? scan.current)?.focus()
  }, [barSlot])
  const shown = `${panes.length}-${pane?.name ?? 'cart'}`
  useEffect(focusBar, [focusBar, shown])
  useEffect(() => {
    // After a tap; a button reached and pressed with the keyboard keeps the focus.
    const refocus = (e: MouseEvent): void => {
      if (e.detail > 0) focusBar()
    }
    window.addEventListener('click', refocus)
    return () => window.removeEventListener('click', refocus)
  }, [focusBar])

  const onKey = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const keys: Record<string, () => void> = {
      F1: () => open({ name: 'products' }),
      F2: () => open({ name: 'customer' }),
      F3: () => open({ name: 'find' }),
      F4: () =>
        setMode(cart.mode === 'now' ? 'pickup' : cart.mode === 'pickup' ? 'delivery' : 'now'),
      F6: () => cart.lines.length > 0 && open({ name: 'discount' }),
      F7: () => open({ name: 'tax' }),
      F8: hold,
      F9: go
    }
    if (keys[e.key]) {
      e.preventDefault()
      // What a supervisor is looking at does not change under them.
      if (approving && e.key !== 'F9') return
      if (atTill && e.key !== 'F9') {
        if (!session) say(['Open the till first.', "Ouvrez d'abord la caisse."])
        return
      }
      if (e.key === 'F4' && cart.order) return
      keys[e.key]()
    } else if (e.key === 'Escape' && !e.defaultPrevented) {
      if (pane?.name !== 'done') till.back()
    } else if (e.key.length === 1 && e.key !== ' ') {
      focusBar()
    }
  }
  const keyHandler = useRef(onKey)
  useEffect(() => {
    keyHandler.current = onKey
  })
  useEffect(() => {
    const listen = (e: KeyboardEvent): void => keyHandler.current(e)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])

  const exit = useCallback(() => void navigate({ to: '/' }), [navigate])
  const pendingSave = isChanged(cart) && !cart.handingOver
  const where =
    cart.mode === 'pickup'
      ? `${siteOf(cart.pickupStore).name.split(' - ')[0]}, ${till.date(cart.date)}`
      : `${cart.address || l('Address needed', 'Adresse à inscrire')}, ${till.date(cart.date)}`

  return (
    <TillContext.Provider value={till}>
      <div
        className={classes.till}
        lang={language}
        // Typing answers what a message asked for; only an Undo stays on offer.
        onInput={() => setNotice((n) => (n?.undo ? n : null))}
      >
        <header className={`${shell.titleBar} ${classes.top}`}>
          <b>{l('Point of sale', 'Point de vente')}</b>
          <span className={classes.draftMark}>
            {l('Draft - sample data', 'Ébauche - données fictives')}
          </span>
          <span className={classes.topEnd}>MTL - {l('Till 01', 'Caisse 01')}</span>
          <button type="button" onClick={() => setLanguage(language === 'en' ? 'fr' : 'en')}>
            {language === 'en' ? 'Français' : 'English'}
          </button>
          <button
            type="button"
            onClick={() => pane?.name !== 'cashier' && open({ name: 'cashier' })}
          >
            {cashier.short} - {l('Switch cashier', 'Changer de caissier')}
          </button>
          <button type="button" onClick={exit}>
            {l('Exit', 'Quitter')}
          </button>
        </header>

        <main className={classes.left} data-approving={approving || undefined}>
          {cart.order && !atTill && (
            <div className={classes.orderBand}>
              <b>
                {l('Order', 'Commande')} {cart.order.no}
              </b>
              <span>
                {cart.handingOver
                  ? l('Handing over the ready lines', 'Remise des lignes prêtes')
                  : isChanged(cart)
                    ? l('Changed, not saved', 'Modifiée, non enregistrée')
                    : l('As saved', 'Telle quelle')}
              </span>
            </div>
          )}
          {atTill ? (
            <div className={classes.strip}>
              <div className={classes.who}>
                <span className={classes.dim}>{l('Till', 'Caisse')}</span>
                <b>MTL - {l('Till 01', 'Caisse 01')}</b>
              </div>
              <div className={classes.who}>
                <span className={classes.dim}>{l('Session', 'Session')}</span>
                <b>{session ? sessionNo(session) : l('Closed', 'Fermée')}</b>
              </div>
              {session && (
                <div className={classes.who}>
                  <span className={classes.dim}>{l('Opened', 'Ouverte')}</span>
                  <b>
                    {session.openedAt}, {session.openedBy}
                  </b>
                </div>
              )}
            </div>
          ) : (
            <div className={classes.strip}>
              <div
                className={classes.modes}
                role="group"
                aria-label={l('How the goods leave', 'Départ des articles')}
              >
                {MODES.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    className={classes.mode}
                    aria-pressed={cart.mode === m.key}
                    disabled={!!cart.order && m.key === 'now'}
                    title={tr(m.hint)}
                    onClick={() => setMode(m.key)}
                  >
                    {tr(m.name)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={classes.who}
                data-missing={(order && !cart.customer) || undefined}
                onClick={() => open({ name: 'customer' })}
              >
                <span className={classes.dim}>{l('Customer', 'Client')} (F2)</span>
                <b>
                  {cart.customer?.name ??
                    (order
                      ? l('Choose a customer', 'Choisir un client')
                      : l('Walk-in customer', 'Client de passage'))}
                </b>
              </button>
              {cart.mode !== 'now' && (
                <button
                  type="button"
                  className={classes.who}
                  data-missing={(cart.mode === 'delivery' && !cart.address.trim()) || undefined}
                  onClick={() => open({ name: 'fulfilment' })}
                >
                  <span className={classes.dim}>
                    {cart.mode === 'pickup'
                      ? l('Pickup at', 'Ramassage à')
                      : l('Deliver to', 'Livrer à')}
                  </span>
                  <b>{where}</b>
                </button>
              )}
            </div>
          )}
          <div className={classes.scan}>
            <div ref={setBarSlot} className={classes.barSlot} />
            <ScanBox
              inputRef={scan}
              onQuantity={(qty) => {
                const line = cart.lines.find((x) => x.id === cursor)
                if (paying) open({ name: 'line', id: 0 })
                else if (line && line.stage !== 'fulfilled') till.patchLine(line.id, { qty })
              }}
              onMove={moveCursor}
              onOpen={() =>
                cursor !== null && cart.lines.some((x) => x.id === cursor) && openLine(cursor)
              }
            />
          </div>
          <ErrorBoundary scope="posDraftList" resetKey={shown}>
            {pane && isList(pane) ? (
              <ListBody key={shown} pane={pane} held={held} />
            ) : !session ? (
              <div className={classes.empty}>
                <p>{l('The till is closed.', 'La caisse est fermée.')}</p>
              </div>
            ) : (
              <CartLines
                cursor={cursor}
                onOpen={openLine}
                held={held.length}
                ready={FOUND.filter((f) => f.kind === 'order').length}
              />
            )}
          </ErrorBoundary>
          {notice && (
            <div className={classes.toast} role="status">
              <span>{tr(notice.message)}</span>
              {notice.undo && (
                <button
                  type="button"
                  onClick={() => {
                    setCart(notice.undo ?? cart)
                    setNotice(null)
                  }}
                >
                  {l('Undo', 'Rétablir')}
                </button>
              )}
            </div>
          )}
          <div ref={setFootSlot} className={classes.footSlot} />
          <div className={classes.totals}>
            <dl className={classes.breakdown}>
              <Row name={l('Subtotal', 'Sous-total')} value={money(totals.subtotal)} />
              {totals.discount > 0 && (
                <Row
                  name={
                    cart.discountBy
                      ? `${l('Discount', 'Rabais')} (${cart.discountBy})`
                      : l('Discount', 'Rabais')
                  }
                  value={money(-totals.discount)}
                />
              )}
              {totals.delivery > 0 && (
                <Row name={l('Delivery', 'Livraison')} value={money(totals.delivery)} />
              )}
              {totals.taxes.map((x) => (
                <Row key={x.name[0]} name={tr(x.name)} value={money(x.amount)} />
              ))}
              {totals.taxes.length === 0 && (
                <Row name={l('Taxes', 'Taxes')} value={l('Exempt', 'Exempté')} />
              )}
            </dl>
            <dl className={classes.breakdown}>
              <Row name={l('Items', 'Articles')} value={String(totals.units)} />
              {totals.deposit > 0 && (
                <Row name={l('Deposit', 'Acompte')} value={money(-totals.deposit)} />
              )}
              {totals.paid !== 0 && <Row name={l('Paid', 'Payé')} value={money(-totals.paid)} />}
            </dl>
            <div className={classes.total}>
              <span>
                {totals.deposit > 0 || totals.paid !== 0
                  ? l('Balance', 'Solde')
                  : l('Total', 'Total')}
              </span>
              <b>{money(totals.balance)}</b>
            </div>
          </div>
        </main>

        <aside className={classes.right} ref={right}>
          <div ref={setRightSlot} className={classes.rightSlot} />
          <ErrorBoundary scope="posDraft" resetKey={pane?.name ?? 'home'}>
            {/* Keyed: a pane opened again starts from the cart as it is now. */}
            {pane && isList(pane) ? null : pane ? (
              <PaneBody
                key={`${panes.length}-${pane.name}-${'id' in pane ? pane.id : ''}`}
                pane={pane}
                onComplete={complete}
                onVoid={() => clear(['Cart voided.', 'Panier annulé.'])}
                onNext={() => setPanes([])}
              />
            ) : !session ? (
              <ClosedPane />
            ) : (
              <>
                <HomePane
                  onHold={hold}
                  onVoid={() => {
                    if (paying) return open({ name: 'void' })
                    // An order only leaves the cart; one without lines has nothing to keep.
                    if (cart.order) clear(['Order closed.', 'Commande fermée.'])
                    else if (cart.lines.length === 0) clear(['Cart cleared.', 'Panier vidé.'])
                    else open({ name: 'void' })
                  }}
                />
                <footer className={classes.paneFooter}>
                  {pendingSave ? (
                    <div className={classes.pair}>
                      <Big onClick={pay}>{l('Payment', 'Paiement')}</Big>
                      <Big
                        primary
                        onClick={() => complete(['Order saved', 'Commande enregistrée'], 0)}
                      >
                        {l('Save changes', 'Enregistrer')} <small>F9</small>
                      </Big>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={classes.pay}
                      data-primary
                      disabled={cart.lines.length === 0}
                      onClick={pay}
                    >
                      <span>
                        {totals.balance < 0
                          ? l('Refund', 'Rembourser')
                          : order && !cart.handingOver
                            ? l('Pay or deposit', 'Payer ou acompte')
                            : l('Pay', 'Payer')}{' '}
                        <small>F9</small>
                      </span>
                      <b>{money(Math.abs(totals.balance))}</b>
                    </button>
                  )}
                </footer>
              </>
            )}
          </ErrorBoundary>
        </aside>
      </div>
    </TillContext.Provider>
  )
}

function Row({ name, value }: { name: string; value: string }): React.JSX.Element {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  )
}

function PaneBody({
  pane,
  onComplete,
  onVoid,
  onNext
}: {
  pane: Pane
  onComplete: (title: Bi, change: number) => void
  onVoid: () => void
  onNext: () => void
}): React.JSX.Element | null {
  const { cart, patch, patchLine, cashier, l } = useTill()
  if ('id' in pane) {
    const line = cart.lines.find((x) => x.id === pane.id)
    if (!line) return null
    switch (pane.name) {
      case 'line':
        return <LinePane line={line} />
      case 'price':
        return <PricePane line={line} tried={pane.tried} />
      case 'lineDiscount':
        return (
          <DiscountPane
            title={l('Line discount', 'Rabais sur la ligne')}
            on={productOf(line.no).name}
            gross={line.price * line.qty}
            limit={cashier.limits.line}
            value={line.discount}
            approvedBy={line.discountBy}
            tried={pane.tried}
            onApply={(discount, discountBy) => patchLine(line.id, { discount, discountBy })}
          />
        )
      case 'lineTax':
        return <LineTaxPane line={line} />
      case 'lineNote':
        return (
          <NotePane
            title={l('Line note', 'Note de la ligne')}
            value={line.note ?? ''}
            onApply={(note) => patchLine(line.id, { note: note || undefined })}
          />
        )
    }
  }
  switch (pane.name) {
    case 'fulfilment':
      return <FulfilmentPane />
    case 'discount':
      return (
        <DiscountPane
          title={l('Cart discount', 'Rabais sur le panier')}
          on={['the cart', 'le panier']}
          gross={cart.lines.reduce((sum, x) => sum + (x.returnOf ? 0 : lineTotal(x)), 0)}
          limit={cashier.limits.cart}
          value={cart.discount}
          approvedBy={cart.discountBy}
          tried={pane.tried}
          onApply={(discount, discountBy) => patch({ discount, discountBy })}
        />
      )
    case 'tax':
      return <TaxPane />
    case 'staff':
      return <StaffPane />
    case 'note':
      return (
        <NotePane
          title={l('Cart note', 'Note du panier')}
          value={cart.note}
          onApply={(note) => patch({ note })}
        />
      )
    case 'more':
      return <GiftPane />
    case 'pay':
      return <PayPane tried={pane.tried} approved={pane.approved} onComplete={onComplete} />
    case 'void':
      return <VoidPane onVoid={onVoid} />
    case 'cashier':
      return <CashierPane />
    case 'approval':
      return <ApprovalPane request={pane.request} />
    case 'done':
      return <DonePane title={pane.title} change={pane.change} onNext={onNext} />
  }
}

/** The table in the cart's place. */
function ListBody({ pane, held }: { pane: ListPane; held: Found[] }): React.JSX.Element {
  const { cart } = useTill()
  switch (pane.name) {
    case 'products':
      return <ProductList pane={pane} />
    case 'stock':
      return <StockList no={pane.no} line={cart.lines.find((x) => x.id === pane.line)} />
    case 'batches':
      return <BatchList no={pane.no} line={cart.lines.find((x) => x.id === pane.line)} />
    case 'customer':
      return <CustomerList />
    case 'newCustomer':
      return <CustomerForm />
    case 'find':
      return <FindList pane={pane} held={held} />
    case 'receipt':
      return <ReceiptList no={pane.no} kept={pane.picked} />
    case 'drawer':
      return <DrawerList pane={pane} />
    case 'count':
      return <CountList to={pane.to} />
    case 'float':
      return <FloatList />
    case 'report':
      return <ReportList report={pane.report} />
  }
}
