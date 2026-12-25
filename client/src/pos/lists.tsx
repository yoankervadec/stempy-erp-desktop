import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type UseQueryResult
} from '@tanstack/react-query'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Reasons, Unreadable } from './cartPanes'
import type { CatalogProduct } from './catalog'
import { daysBetween, parseEntry, plain, scaled, unscaled } from './cents'
import { useFrame } from './frameContext'
import { NumberPad } from './NumberPad'
import { BarInput, Big, Choice, Figure, Tag, Tile } from './parts'
import { PrintOutcome } from './payPanes'
import { matches } from './search'
import { useReason, useSalesStaff } from './setup'
import { Sheet, type SheetRow } from './Sheet'
import { useTill, type ListPane } from './tillContext'
import {
  NO_EXEMPTION,
  productLines,
  type Availability,
  type AvailabilityAnswer,
  type CustomerRow,
  type Employee,
  type ReceiptDetail,
  type ReceiptLine,
  type ReceiptRow,
  type SuspendedCart
} from './types'
import classes from './Till.module.css'
import { posCall, refusedLines } from './wire'

/** The rows drawn at once; past them, the search is to be made narrower. */
const SHOWN = 100
/** Typing in a list the server searches waits this long. */
const SEARCH_PAUSE = 250

/** A row of a list; its key comes from the row itself. */
type Row = Omit<SheetRow, 'key' | 'pressed' | 'off'>

/**
 * Any list, in the cart's place: the input bar filters it, the arrows move in it,
 * Enter does what the green button does, and the right side holds the actions of the
 * row chosen. The rest of the screen (customer, totals) does not move.
 */
function ListView<T>({
  title,
  heading,
  columns,
  ask,
  text,
  onText,
  rows,
  keyOf,
  draw,
  onEnter,
  marked,
  chosen,
  onTap,
  loading,
  nothing,
  children,
  footer
}: {
  title: string
  heading?: string
  /** Over the two columns at the right end. */
  columns: [string, string]
  ask: string
  text: string
  onText: (text: string) => void
  rows: T[]
  keyOf: (row: T) => string
  draw: (row: T) => Row
  onEnter: (row: T | undefined, shift: boolean) => void
  /** Several may be chosen (a return): how many of each, '' for none. */
  marked?: (row: T) => string
  /** Several may be chosen, each once: a box on every row. */
  chosen?: (row: T) => boolean
  onTap?: (row: T) => void
  loading?: boolean
  /** Said when there are no rows, instead of that nothing matches. */
  nothing?: string
  /** The right side, for the row chosen. */
  children: (row: T | undefined) => ReactNode
  footer: (row: T | undefined) => ReactNode
}): React.JSX.Element {
  const [at, setAt] = useState<string>()
  const found = rows.findIndex((r) => keyOf(r) === at)
  const index = found < 0 ? 0 : found
  const current = rows[index] as T | undefined
  return (
    <>
      <BarInput
        label={ask}
        value={text}
        onChange={onText}
        onClear={() => onText('')}
        onEnter={(shift) => onEnter(current, shift)}
        onMove={(step) => {
          const next = rows[index + step]
          if (next) setAt(keyOf(next))
        }}
      />
      <Sheet
        title={title}
        heading={heading ?? title}
        columns={columns}
        at={current && keyOf(current)}
        multi={!!chosen}
        empty={loading ? '...' : nothing}
        rows={rows.map((r) => {
          const row = draw(r)
          const key = keyOf(r)
          if (marked) return { ...row, key, lead: marked(r), pressed: marked(r) !== '' }
          return chosen
            ? { ...row, key, lead: <span className={classes.box} />, pressed: chosen(r) }
            : { ...row, key }
        })}
        onTap={(key) => {
          setAt(key)
          const row = rows.find((r) => keyOf(r) === key)
          if (row) onTap?.(row)
        }}
        footer={footer(current)}
      >
        {children(current)}
      </Sheet>
    </>
  )
}

/** What was typed, once the typing pauses. */
function useSettled(text: string): string {
  const [settled, setSettled] = useState(text)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text.trim()), SEARCH_PAUSE)
    return () => clearTimeout(timer)
  }, [text])
  return settled
}

/**
 * What the rows on screen have in stock, asked once the list settles: the catalog has
 * no stock, which changes too fast to be kept.
 */
function useAvailability(products: CatalogProduct[]): {
  of: (id: number) => Availability | undefined
  workDate: string
  error: unknown
} {
  const ids = useSettled(products.map((p) => p.id).join(','))
  const { data, error } = useQuery({
    queryKey: ['pos', 'availability', ids],
    queryFn: () =>
      posCall<AvailabilityAnswer>({
        method: 'POST',
        path: '/pos/availability',
        body: { productIds: ids.split(',').map(Number) }
      }),
    enabled: ids !== '',
    staleTime: 0,
    gcTime: 0,
    placeholderData: keepPreviousData
  })
  const byId = useMemo(() => new Map(data?.data.map((a) => [a.productId, a])), [data])
  return { of: (id) => byId.get(id), workDate: data?.workDate ?? '', error }
}

/**
 * Browsing the catalog kept here: a tap chooses a product, another lets it go, and the
 * green button asks how many of each, one after the other, then shows the cart. Nothing
 * is added before the last answer. `returning`: the same for what comes back without a
 * receipt, all of it in one request, so a supervisor is asked once.
 */
export function ProductList({
  pane
}: {
  pane: Extract<ListPane, { name: 'products' }>
}): React.JSX.Element {
  const { catalog, state, store, attempt, home, report, resolve, say } = useTill()
  const returning = !!pane.returning
  const { t, count, money } = useFrame()
  const [text, setText] = useState(pane.text ?? '')
  const [category, setCategory] = useState<number>()
  /** In the order chosen; kept from one search or category to the next. */
  const [chosen, setChosen] = useState<number[]>([])
  /** What was scanned to come back, by product: what the pad offers. */
  const [scanned, setScanned] = useState<Record<number, string>>({})
  const [asking, setAsking] = useState<{ products: CatalogProduct[]; answers: string[] }>()
  const picked = chosen.flatMap((id) => catalog.get(id) ?? [])
  const { quantity, code } = parseEntry(text)
  const { rows, total } = catalog.search(code, SHOWN, category)
  const stock = useAvailability(rows)
  const categories = catalog.browse()
  useEffect(() => {
    catalog.sync().catch(report)
  }, [catalog, report])

  const inCart = (p: CatalogProduct): number =>
    productLines(state.cart).filter((x) => x.productId === p.id && x.lineKind === 'SALE').length
  const salesUnit = (p: CatalogProduct): string =>
    p.units.find((u) => u.unitOfMeasureId === p.salesUnitId)?.code ?? p.unitCode

  const toggle = (p: CatalogProduct): void => {
    setChosen((ids) => (ids.includes(p.id) ? ids.filter((id) => id !== p.id) : [...ids, p.id]))
    if (returning) setScanned((all) => ({ ...all, [p.id]: '1' }))
  }
  const add = (products: CatalogProduct[]): void => setAsking({ products, answers: [] })
  function answer(given: string): void {
    if (!asking) return
    const { products } = asking
    const answers = [...asking.answers, given]
    if (answers.length < products.length) return setAsking({ products, answers })
    setAsking(undefined)
    if (returning) return bringBack(products, answers)
    // Its number is a code the server reads as a scan, in the product's sales unit.
    products.forEach((p, i) => resolve(p.productNo, answers[i]))
    home()
  }
  /** Its number is a code there too, in the product's sales unit. */
  function bringBack(products: CatalogProduct[], quantities: string[]): void {
    const lines = products.map((p, i) => ({ code: p.productNo, quantity: quantities[i] }))
    const what = products.map((p, i) => `${count(quantities[i])} x ${p.name}`).join(', ')
    attempt(
      `${t('noReceiptReturn')}: ${what}`,
      (approval) => store.post('returns', { lines }, { approval, versioned: true }),
      home
    )
  }
  /** One scan is one more to bring back ("3*" for three). */
  function scanBack(p: CatalogProduct): void {
    const before = chosen.includes(p.id) ? (scanned[p.id] ?? '1') : '0'
    const now = plain(unscaled(scaled(before, 4) + scaled(quantity, 4), 4))
    setScanned({ ...scanned, [p.id]: now })
    if (!chosen.includes(p.id)) setChosen([...chosen, p.id])
    say(t('added', { quantity: count(now), name: p.name }))
    setText('')
  }
  function enter(p: CatalogProduct | undefined, shift: boolean): void {
    if (shift) return p && toggle(p)
    if (returning && code) {
      const known = catalog.find(code)
      if (known) return scanBack(known)
      // Never left in the bar: the next scan would be typed after it.
      if (!p) {
        say(t('nothingMatches'))
        return setText('')
      }
    }
    // A code scanned here is taken as it would be over the cart, or marked if unknown.
    const known = code ? catalog.find(code) : undefined
    if (code && (known || !p)) {
      if (!resolve(code, quantity)) return
      if (chosen.length === 0 && (pane.typed || !known)) return home()
      if (known) say(t('added', { quantity: count(quantity), name: known.name }))
      return setText('')
    }
    if (picked.length > 0) add(picked)
    else if (p) add([p])
  }
  const asked = asking?.products[asking.answers.length]
  /** "2 / 3 - PR0002 - $4.50 / UN - In stock: 12 UN" */
  function about(p: CatalogProduct): string {
    const here = stock.of(p.id)?.available
    const of = asking && asking.products.length > 1
    return [
      of && `${asking.answers.length + 1} / ${asking.products.length}`,
      p.productNo,
      p.unitPrice !== null ? `${money(p.unitPrice)} / ${salesUnit(p)}` : salesUnit(p),
      here !== undefined && `${t('inStock')}: ${count(here)} ${p.unitCode}`
    ]
      .filter(Boolean)
      .join(' - ')
  }
  return (
    <>
      <ListView
        title={t(returning ? 'noReceiptReturn' : 'products')}
        heading={
          total > rows.length ? t('productsShown', { shown: rows.length, total }) : undefined
        }
        columns={[t('inStock'), t('price')]}
        ask={t(returning ? 'scanReturn' : 'productSearch')}
        text={text}
        onText={(v) => (pane.typed && !v && chosen.length === 0 ? home() : setText(v))}
        rows={rows}
        keyOf={(p) => String(p.id)}
        draw={(p) => {
          const here = stock.of(p.id)?.available
          return {
            title: p.name,
            detail: (
              <>
                <span>{p.productNo}</span>
                {inCart(p) > 0 && <Tag strong>{t('cart')}</Tag>}
              </>
            ),
            mid: here !== undefined && `${count(here)} ${p.unitCode}`,
            warn: here !== undefined && scaled(here, 4) <= 0,
            end: p.unitPrice !== null && money(p.unitPrice)
          }
        }}
        chosen={(p) => chosen.includes(p.id)}
        onTap={toggle}
        onEnter={enter}
        footer={() => (
          <Big primary disabled={picked.length === 0} onClick={() => add(picked)}>
            {t(returning ? 'returnTile' : 'addToCart')}
            {picked.length > 1 && ` (${picked.length})`}
          </Big>
        )}
      >
        {(p) => (
          <>
            {returning && <p className={classes.notice}>{t('noReceiptHint')}</p>}
            {picked.length === 0 && <p className={classes.notice}>{t('productsHint')}</p>}
            {(picked.length > 1 || picked.some((c) => !rows.includes(c))) && (
              <>
                <h3 className={classes.heading}>{t('chosen', { count: picked.length })}</h3>
                <div className={classes.chosen}>
                  {picked.map((c) => (
                    <Choice
                      key={c.id}
                      active
                      title={c.name}
                      detail={c.productNo}
                      onClick={() => toggle(c)}
                    />
                  ))}
                </div>
              </>
            )}
            {categories.length > 1 && (
              <div className={`${classes.tiles3} ${classes.categories}`}>
                <Tile
                  label={t('allCategories')}
                  active={category === undefined}
                  onClick={() => setCategory(undefined)}
                />
                {categories.map((c) => (
                  <Tile
                    key={c.id}
                    label={c.name}
                    active={category === c.id}
                    onClick={() => setCategory(c.id)}
                  />
                ))}
              </div>
            )}
            {p && (
              <>
                <h3 className={classes.heading}>{p.productNo}</h3>
                <p className={classes.notice}>{p.name}</p>
                {p.unitPrice !== null && (
                  <Figure name={`${t('unitPrice')} (${salesUnit(p)})`} value={money(p.unitPrice)} />
                )}
                {stock.error != null && <Unreadable error={stock.error} />}
                <Stock product={p} stock={stock.of(p.id)} workDate={stock.workDate} />
              </>
            )}
          </>
        )}
      </ListView>
      {asking && asked && (
        <NumberPad
          key={asking.answers.length}
          title={asked.name}
          detail={about(asked)}
          kind="quantity"
          positive
          // "3*" typed before the search is for one product.
          value={scanned[asked.id] ?? (asking.products.length === 1 ? quantity : '1')}
          action={t(
            asking.answers.length < asking.products.length - 1
              ? 'nextOne'
              : returning
                ? 'returnTile'
                : 'addToCart'
          )}
          onDone={answer}
          onClose={() => setAsking(undefined)}
        />
      )}
    </>
  )
}

/** Here, at every other site, and when more is expected. */
function Stock({
  product,
  stock,
  workDate
}: {
  product: CatalogProduct
  stock: Availability | undefined
  workDate: string
}): React.JSX.Element | null {
  const { info } = useTill()
  const { t, count, date } = useFrame()
  // A service has none.
  if (!stock) return null
  const next = stock.nextReceipt
  return (
    <>
      <h3 className={classes.heading}>
        {t('inStock')} ({product.unitCode})
      </h3>
      <Figure name={info.store.name} value={count(stock.available)} />
      {stock.others.map((s) => (
        <Figure key={s.siteId} name={s.name} value={count(s.available)} />
      ))}
      {next && (
        <Figure
          name={t('nextReceipt')}
          value={
            next.source === 'MANUAL'
              ? date(next.date)
              : t('nextReceiptDays', { days: daysBetween(workDate, next.date) })
          }
        />
      )}
    </>
  )
}

/** The server's own limit. */
const MIN_CUSTOMER_SEARCH = 2

export function CustomerList({ paying }: { paying?: boolean }): React.JSX.Element {
  const { state, store, home, open, report } = useTill()
  const queryClient = useQueryClient()
  const { t } = useFrame()
  const [text, setText] = useState('')
  const search = useSettled(text)
  const tooShort = text.trim().length < MIN_CUSTOMER_SEARCH
  const { data, error, isFetching } = useQuery({
    queryKey: ['pos', 'customers', search],
    queryFn: async () =>
      (
        await posCall<{ data: CustomerRow[] }>({
          method: 'GET',
          path: '/pos/customers',
          query: { search, limit: 50 }
        })
      ).data,
    enabled: search.length >= MIN_CUSTOMER_SEARCH,
    staleTime: 0,
    placeholderData: keepPreviousData
  })
  /** Chosen, they show in the cart's place: checked before going on. */
  const choose = (c: CustomerRow): void => {
    store.patch({ customerId: c.id }).then(() => {
      queryClient.setQueryData(customerKey(c.id), c)
      home()
      open({ name: 'profile', paying })
    }, report)
  }
  // Enter right after typing: what it would choose is not what was typed yet.
  const stale = tooShort || isFetching || search !== text.trim()
  return (
    <ListView
      title={t('customers')}
      columns={[t('phone'), t('city')]}
      ask={t('customerSearch')}
      text={text}
      onText={setText}
      rows={tooShort ? [] : (data ?? [])}
      loading={!tooShort && stale}
      nothing={tooShort ? t('customerSearchHint') : undefined}
      keyOf={(c) => String(c.id)}
      draw={(c) => ({ title: c.name, detail: c.customerNo, mid: c.phone, end: c.city })}
      onEnter={(c) => c && !stale && choose(c)}
      footer={(c) => (
        <Big primary disabled={!c || stale} onClick={() => c && choose(c)}>
          {t('chooseCustomer')}
        </Big>
      )}
    >
      {() => (
        <>
          {error && <Unreadable error={error} />}
          <div className={classes.tiles2}>
            <Tile
              label={t('walkIn')}
              disabled={!state.cart?.customerId}
              onClick={() => store.patch({ customerId: null }).then(home, report)}
            />
          </div>
        </>
      )}
    </ListView>
  )
}

const customerKey = (id: number | null | undefined): unknown[] => ['pos', 'customer', id]

/**
 * Who the cart is for, in the cart's place. The input bar still scans: a scan goes on
 * with the sale. To read only: the server lets a till find customers, not change them
 * (docs/ROADMAP.md, POS server asks). `paying`: how much they pay on their account is
 * asked at once.
 */
export function CustomerProfile({ paying }: { paying?: boolean }): React.JSX.Element {
  const { state, store, home, open, report, say } = useTill()
  const { t } = useFrame()
  const [asking, setAsking] = useState(!!paying)
  const id = state.cart?.customerId
  const ref = state.cart?._refs?.customerId
  const { data, error } = useQuery({
    queryKey: customerKey(id),
    // The search is the only route; the customer with exactly that number comes first.
    queryFn: async () =>
      (
        await posCall<{ data: CustomerRow[] }>({
          method: 'GET',
          path: '/pos/customers',
          query: { search: ref?.title, limit: 1 }
        })
      ).data.find((c) => c.id === id) ?? null,
    enabled: !!ref,
    staleTime: 0
  })
  const name = data?.name ?? ref?.subtitle
  /** The cart becomes that payment: its total is the amount, taken as a sale's is. */
  function pay(accountPayment: string): void {
    setAsking(false)
    // Their exemption on file came with them: a payment has no taxes to take off.
    const exempt = state.cart?.taxExemptionCode != null
    store.patch({ accountPayment, ...(exempt && NO_EXEMPTION) }).then(() => {
      home()
      open({ name: 'pay' })
    }, report)
  }
  const rows: [string, string | null | undefined][] = [
    [t('name'), name],
    [t('customerNo'), data?.customerNo ?? ref?.title],
    [t('phone'), data?.phone],
    [t('city'), data?.city]
  ]
  return (
    <Sheet
      form
      title={t('customer')}
      columns={['', '']}
      rows={rows.map(([title, value]) => ({ key: title, title, end: value || '-' }))}
      footer={
        <Big primary onClick={home}>
          {t('backToSale')} <small>F9</small>
        </Big>
      }
    >
      {error && <Unreadable error={error} />}
      <div className={classes.tiles2}>
        <Tile label={t('changeCustomer')} hotkey="F2" onClick={() => open({ name: 'customer' })} />
        <Tile
          label={t('walkIn')}
          onClick={() => store.patch({ customerId: null }).then(home, report)}
        />
        <Tile
          label={t('accountPayment')}
          onClick={() =>
            // It takes a cart of its own.
            productLines(state.cart).length > 0 ? say(t('finishCartFirst')) : setAsking(true)
          }
        />
      </div>
      {asking && (
        <NumberPad
          title={t('accountPayment')}
          detail={name ?? undefined}
          kind="amount"
          positive
          value=""
          action={t('pay')}
          onDone={pay}
          onClose={() => setAsking(false)}
        />
      )}
    </Sheet>
  )
}

/** Who the sale counts for, by name or number; a badge is a number and Enter. */
export function SalesStaffList(): React.JSX.Element {
  const { state, store, home, report, say } = useTill()
  const { t } = useFrame()
  const [text, setText] = useState('')
  const { data, error } = useSalesStaff()
  const typed = text.trim().toLowerCase()
  const isTyped = (e: Employee): boolean => e.employeeNo.toLowerCase() === typed
  // The number typed in full comes before those that only contain it.
  const rows = (data ?? [])
    .filter((e) => matches(text, e.name, e.employeeNo))
    .sort((a, b) => Number(isTyped(b)) - Number(isTyped(a)))
  function choose(e: Employee | undefined): void {
    if (e) return void store.patch({ salesStaffId: e.id }).then(home, report)
    // Never left in the bar: the next badge would be typed after it.
    say(t('nothingMatches'))
    setText('')
  }
  return (
    <ListView
      title={t('salesperson')}
      columns={['', '']}
      ask={t('salespersonSearch')}
      text={text}
      onText={setText}
      rows={rows}
      loading={!data && !error}
      keyOf={(e) => String(e.id)}
      draw={(e) => ({
        title: e.name,
        detail: (
          <>
            <span>{e.employeeNo}</span>
            {e.id === state.cart?.salesStaffId && <Tag strong>{t('cart')}</Tag>}
          </>
        )
      })}
      onEnter={choose}
      footer={(e) => (
        <Big primary disabled={!e || state.busy} onClick={() => choose(e)}>
          {t('salespersonChoose')}
        </Big>
      )}
    >
      {() => (
        <>
          {error && <Unreadable error={error} />}
          <p className={classes.notice}>{t('salespersonHint')}</p>
        </>
      )}
    </ListView>
  )
}

/** Held carts, to go on with, and receipts, to return from or print again. */
export function FindList({
  pane
}: {
  pane: Extract<ListPane, { name: 'find' }>
}): React.JSX.Element {
  const [kind, setKind] = useState(pane.kind ?? 'held')
  const { t } = useFrame()
  const kinds = (
    <div className={classes.segments}>
      <Tile label={t('held')} active={kind === 'held'} onClick={() => setKind('held')} />
      <Tile label={t('receipts')} active={kind === 'receipt'} onClick={() => setKind('receipt')} />
    </div>
  )
  return kind === 'held' ? (
    <HeldList kinds={kinds} />
  ) : (
    <ReceiptsList kinds={kinds} first={pane.text ?? ''} />
  )
}

function HeldList({ kinds }: { kinds: ReactNode }): React.JSX.Element {
  const { state, store, home, attempt, say } = useTill()
  const { t, money, time } = useFrame()
  const [text, setText] = useState('')
  const { data, error, isFetching } = useQuery({
    queryKey: ['pos', 'suspended'],
    queryFn: async () =>
      (await posCall<{ data: SuspendedCart[] }>({ method: 'GET', path: '/pos/carts/suspended' }))
        .data,
    staleTime: 0,
    gcTime: 0
  })
  const rows = (data ?? []).filter((c) =>
    matches(text, c.customer?.name, c.customer?.customerNo, c.note, c.suspendedBy.name)
  )
  const resume = (c: SuspendedCart | undefined): void => {
    if (!c) return
    if (productLines(state.cart).length > 0) return say(t('finishCartFirst'))
    attempt(
      `${t('resume')} : ${c.customer?.name ?? t('walkIn')}, ${money(c.total)}`,
      (approval) => store.resume(c.id, approval),
      home
    )
  }
  return (
    <ListView
      title={t('held')}
      columns={[t('items'), t('total')]}
      ask={t('searchCarts')}
      text={text}
      onText={setText}
      rows={rows}
      loading={isFetching}
      keyOf={(c) => String(c.id)}
      draw={(c) => ({
        title: c.customer?.name ?? t('walkIn'),
        detail: (
          <>
            <span>{time(c.suspendedAt)}</span>
            <span>{c.suspendedBy.name}</span>
            {c.note && <Tag>{c.note}</Tag>}
          </>
        ),
        mid: c.lines,
        end: money(c.total)
      })}
      onEnter={resume}
      footer={(c) => (
        <Big primary disabled={!c} onClick={() => resume(c)}>
          {t('resume')}
        </Big>
      )}
    >
      {() => (
        <>
          {kinds}
          {error && <Unreadable error={error} />}
        </>
      )}
    </ListView>
  )
}

function ReceiptsList({ kinds, first }: { kinds: ReactNode; first: string }): React.JSX.Element {
  const { open, print } = useTill()
  const { t, money, date } = useFrame()
  const [text, setText] = useState(first)
  const typed = useSettled(text)
  // A whole receipt number is looked for in every store; else the last ones, filtered here.
  const receiptNo = /^\d{4,}-\d{6,}$/.test(typed) ? typed : undefined
  const { data, error, isFetching } = useQuery({
    queryKey: ['pos', 'receipts', receiptNo],
    queryFn: async () =>
      (
        await posCall<{ data: ReceiptRow[] }>({
          method: 'GET',
          path: '/pos/receipts',
          query: { receiptNo, limit: 50 }
        })
      ).data,
    staleTime: 0,
    placeholderData: keepPreviousData
  })
  const rows = (data ?? []).filter((r) =>
    matches(text, r.receiptNo, r.customer?.name, r.customer?.customerNo, r.total)
  )
  const choose = (r: ReceiptRow | undefined): void => {
    if (r) open({ name: 'receipt', id: r.id })
  }
  return (
    <ListView
      title={t('receipts')}
      columns={[t('date'), t('total')]}
      ask={t('searchReceipts')}
      text={text}
      onText={setText}
      rows={rows}
      loading={isFetching}
      keyOf={(r) => String(r.id)}
      draw={(r) => ({
        title: r.receiptNo,
        detail: (
          <>
            <span>{r.customer?.name ?? t('walkIn')}</span>
            <span>{r.store.code}</span>
          </>
        ),
        mid: date(r.businessDate),
        end: money(r.total)
      })}
      onEnter={choose}
      footer={(r) => (
        <Big primary disabled={!r} onClick={() => choose(r)}>
          {t('returnItems')}
        </Big>
      )}
    >
      {(r) => (
        <>
          {kinds}
          {error && <Unreadable error={error} />}
          <Tile
            label={t('printAgain')}
            value={r?.receiptNo}
            disabled={!r || print.state.status === 'printing'}
            onClick={() => r && print.copy(r.id, r.receiptNo)}
          />
          <Tile
            label={t('noReceiptReturn')}
            onClick={() => open({ name: 'products', returning: true })}
          />
          <PrintOutcome state={print.state} />
        </>
      )}
    </ListView>
  )
}

const useReceipt = (id: number): UseQueryResult<ReceiptDetail> =>
  useQuery({
    queryKey: ['pos', 'receipt', id],
    queryFn: () => posCall<ReceiptDetail>({ method: 'GET', path: `/pos/receipts/${id}` }),
    staleTime: 0,
    gcTime: 0
  })

/**
 * A receipt about to be undone, for a reason. Which ones may be is the server's to say
 * (this register, its session still open, nothing returned yet).
 */
export function PostVoidList({ id }: { id: number }): React.JSX.Element {
  const { store, attempt, home, say } = useTill()
  const { t, money, count, date } = useFrame()
  const [reason, setReason] = useReason('VOID')
  const { data, error } = useReceipt(id)
  const receipt = data?.receipt
  const undo = (): void => {
    if (!receipt || reason === null) return
    attempt(
      `${t('postVoid')} - ${receipt.receiptNo}, ${money(receipt.total)}`,
      (approval) => store.postVoid(id, reason, approval),
      home
    )
  }
  return (
    <>
      {/* Not on Enter: a scan ends with one. */}
      <BarInput
        label={t('reasonThenVoid')}
        value=""
        onChange={() => undefined}
        onEnter={() => say(t('reasonThenVoid'))}
      />
      <Sheet
        title={t('postVoid')}
        heading={`${t('receipt')} ${receipt?.receiptNo ?? ''}`}
        columns={[t('quantity'), t('refundable')]}
        empty={data ? undefined : '...'}
        rows={(data?.lines ?? []).map((x) => ({
          key: String(x.id),
          title: x.description,
          detail: x.productNo,
          mid: count(x.remaining),
          end: money(x.refundable)
        }))}
        footer={
          <Big primary disabled={!receipt || reason === null} onClick={undo}>
            {t('postVoid')} <small>F9</small>
          </Big>
        }
      >
        {error && <Unreadable error={error} />}
        <p className={classes.notice}>{t('postVoidHint')}</p>
        {receipt && (
          <>
            <Figure name={t('date')} value={date(receipt.businessDate)} />
            <Figure name={t('total')} value={money(receipt.total)} />
          </>
        )}
        <Reasons kind="VOID" value={reason} onChange={setReason} />
      </Sheet>
    </>
  )
}

/**
 * What was bought and costs less now: the difference is given back. Which lines may be,
 * and how much, is the server's to say; today's price beside each only helps to choose.
 */
export function AdjustList({ id }: { id: number }): React.JSX.Element {
  const { state, store, catalog, attempt, home, report, say } = useTill()
  const { t, money, count, date } = useFrame()
  const [text, setText] = useState('')
  const [chosen, setChosen] = useState<number[]>([])
  const [refused, setRefused] = useState<Record<number, string>>({})
  const { data, error, isFetching } = useReceipt(id)
  // The price that dropped may have since this till last asked.
  useEffect(() => {
    catalog.sync().catch(report)
  }, [catalog, report])
  const lines = data?.lines ?? []
  const no = data?.receipt.receiptNo ?? ''
  const code = text.trim()
  const scanned = code ? catalog.find(code)?.productNo : undefined
  const rows = lines.filter(
    (x) => x.productNo === scanned || matches(code, x.productNo, x.description)
  )
  const inCart = (x: ReceiptLine): boolean =>
    productLines(state.cart).some(
      (y) => y.lineKind === 'PRICE_ADJUSTMENT' && y.returnOfLineId === x.id
    )
  const today = (x: ReceiptLine): string | null => catalog.get(x.productId)?.unitPrice ?? null

  function toggle(x: ReceiptLine): void {
    setRefused({})
    setChosen((ids) => (ids.includes(x.id) ? ids.filter((y) => y !== x.id) : [...ids, x.id]))
  }
  function enter(x: ReceiptLine | undefined): void {
    setText('')
    // The same code scanned twice still chooses it: only a tap lets go.
    const line = (scanned && rows.find((y) => !chosen.includes(y.id))) || x
    if (!line) return code ? say(t(data ? 'notOnReceipt' : 'scanAgain', { code })) : undefined
    if (!scanned || !chosen.includes(line.id)) toggle(line)
  }
  function adjust(): void {
    const sent = lines.filter((x) => chosen.includes(x.id)).map((x) => x.id)
    // The server adds them after the cart's lines, without those already there.
    const added = lines.filter((x) => chosen.includes(x.id) && !inCart(x))
    const before = productLines(state.cart).length
    attempt(
      `${t('priceAdjustment')} - ${no}, ${date(data?.receipt.businessDate ?? '')}`,
      (approval) =>
        store.post(
          'price-adjustments',
          { lines: sent.map((lineId) => ({ lineId })) },
          { approval, versioned: true }
        ),
      home,
      (e) => {
        const said = refusedLines(e, before)
        const named = added.flatMap((x, i) => (said[i] ? [[x.id, said[i]] as const] : []))
        setRefused(Object.fromEntries(named))
        return named.length > 0
      }
    )
  }
  return (
    <ListView
      title={t('priceAdjustment')}
      heading={`${t('receipt')} ${no}`}
      columns={[t('remaining'), t('priceToday')]}
      ask={t('scanAdjust')}
      text={text}
      onText={setText}
      rows={rows}
      loading={isFetching}
      keyOf={(x) => String(x.id)}
      draw={(x) => ({
        title: x.description,
        detail: (
          <>
            <span>{x.productNo}</span>
            {inCart(x) && <Tag strong>{t('cart')}</Tag>}
            {refused[x.id] && <Tag warn>{refused[x.id]}</Tag>}
          </>
        ),
        mid: `${count(x.remaining)} / ${count(x.quantity)}`,
        end: today(x) !== null && money(today(x) ?? '0')
      })}
      chosen={(x) => chosen.includes(x.id)}
      onTap={toggle}
      onEnter={enter}
      footer={() => (
        <Big primary disabled={chosen.length === 0 || state.busy} onClick={adjust}>
          {t('adjustLines', { count: chosen.length })} <small>F9</small>
        </Big>
      )}
    >
      {() => (
        <>
          {error && <Unreadable error={error} />}
          <p className={classes.notice}>{t('adjustHint')}</p>
          {data && <Figure name={t('date')} value={date(data.receipt.businessDate)} />}
        </>
      )}
    </ListView>
  )
}

/** A receipt's lines: Enter or a tap marks what comes back, the green button returns it. */
export function ReceiptList({ id }: { id: number }): React.JSX.Element {
  const { state, store, catalog, attempt, open, home, say } = useTill()
  const { t, money, count, date } = useFrame()
  const [text, setText] = useState('')
  /** What comes back, by line, in ten-thousandths as the quantities are. */
  const [picked, setPicked] = useState<Record<number, number>>({})
  const { data, error, isFetching } = useReceipt(id)
  const lines = data?.lines ?? []
  const { quantity, code } = parseEntry(text)
  const scanned = code ? catalog.find(code)?.productNo : undefined
  const rows = lines.filter(
    (x) => x.productNo === scanned || matches(code, x.productNo, x.description)
  )
  const of = (x: ReceiptLine): number => picked[x.id] ?? 0
  const max = (x: ReceiptLine): number => Math.max(0, scaled(x.remaining, 4))
  const chosen = lines.filter((x) => of(x) > 0)
  const all = lines.some((x) => max(x) > 0) && lines.every((x) => of(x) === max(x))
  const no = data?.receipt.receiptNo ?? ''
  const set = (x: ReceiptLine, n: number): void => setPicked((p) => ({ ...p, [x.id]: n }))
  /** One scan is one unit ("3*" for three), never more than was bought and kept. */
  function add(x: ReceiptLine | undefined): void {
    // The same product twice on the receipt: the line that still has some.
    const same = rows.filter((y) => y.productNo === scanned)
    const line = same.find((y) => of(y) < max(y)) ?? same[0] ?? x
    // Never left in the bar: the next scan would be typed after it.
    setText('')
    if (!line) {
      if (code) say(data ? t('notOnReceipt', { code }) : t('scanAgain', { code }))
      return
    }
    const wanted = of(line) + scaled(quantity, 4)
    if (wanted > max(line)) {
      say(t('returnTooMany', { left: count(line.remaining), name: line.description }))
      // A cut length has less than one left: what is left of it.
      if (of(line) > 0 || quantity !== '1') return
    }
    set(line, Math.min(wanted, max(line)))
  }
  /** Tapped: one more, and none again once all of it is chosen. */
  function tap(x: ReceiptLine): void {
    set(x, of(x) >= max(x) ? 0 : Math.min(of(x) + 10_000, max(x)))
  }
  function bringBack(): void {
    const back = chosen.map((x) => ({ lineId: x.id, quantity: plain(unscaled(of(x), 4)) }))
    attempt(
      `${t('returnItems')} - ${no}, ${date(data?.receipt.businessDate ?? '')}`,
      (approval) => store.post('returns', { lines: back }, { approval, versioned: true }),
      home
    )
  }
  return (
    <ListView
      title={`${t('receipt')} ${no}`}
      columns={[t('remaining'), t('refundable')]}
      ask={t('scanReturn')}
      text={text}
      onText={setText}
      rows={rows}
      loading={isFetching}
      keyOf={(x) => String(x.id)}
      draw={(x) => ({
        title: x.description,
        detail: (
          <>
            <span>{x.productNo}</span>
            {max(x) === 0 && <Tag>{t('noReturnLeft')}</Tag>}
          </>
        ),
        mid: `${count(x.remaining)} / ${count(x.quantity)}`,
        end: money(x.refundable)
      })}
      marked={(x) => (of(x) > 0 ? count(unscaled(of(x), 4)) : '')}
      onTap={tap}
      onEnter={add}
      footer={() => (
        <Big primary disabled={chosen.length === 0} onClick={bringBack}>
          {t('returnLines', { count: chosen.length })}
        </Big>
      )}
    >
      {() => (
        <>
          {error && <Unreadable error={error} />}
          {data && <Figure name={t('date')} value={date(data.receipt.businessDate)} />}
          {data?.late && <p className={classes.notice}>{t('lateReturn')}</p>}
          <Choice
            title={t('everything')}
            active={all}
            disabled={lines.every((x) => max(x) === 0)}
            onClick={() => setPicked(Object.fromEntries(lines.map((x) => [x.id, max(x)])))}
          />
          <Tile
            label={t('priceAdjustment')}
            disabled={lines.length === 0}
            onClick={() => open({ name: 'adjust', id })}
          />
          <Tile
            danger
            label={t('postVoid')}
            // Without a line, it took a payment on account: there is no sale to undo.
            disabled={lines.length === 0}
            onClick={() =>
              // It takes a cart of its own.
              productLines(state.cart).length > 0
                ? say(t('finishCartFirst'))
                : open({ name: 'postVoid', id })
            }
          />
        </>
      )}
    </ListView>
  )
}
