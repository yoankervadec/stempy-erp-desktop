import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Unreadable } from './cartPanes'
import type { CatalogProduct } from './catalog'
import { daysBetween, parseEntry, plain, scaled, unscaled } from './cents'
import { useFrame } from './frameContext'
import { BarInput, Big, Choice, Figure, Tag, Tile } from './parts'
import { PrintOutcome } from './payPanes'
import { matches } from './search'
import { Sheet, type SheetRow } from './Sheet'
import { useTill, type ListPane } from './tillContext'
import type {
  Availability,
  AvailabilityAnswer,
  CustomerRow,
  ReceiptDetail,
  ReceiptLine,
  ReceiptRow,
  SuspendedCart
} from './types'
import classes from './Till.module.css'
import { posCall } from './wire'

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
  onEnter: (row: T | undefined) => void
  /** Several may be chosen (a return): how many of each, '' for none. */
  marked?: (row: T) => string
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
        onEnter={() => onEnter(current)}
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
        empty={loading ? '...' : nothing}
        rows={rows.map((r) => {
          const row = draw(r)
          const key = keyOf(r)
          return marked
            ? { ...row, key, lead: marked(r), pressed: marked(r) !== '' }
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

/** Browsing the catalog kept here: tapping chooses, the green button adds. */
export function ProductList({
  pane
}: {
  pane: Extract<ListPane, { name: 'products' }>
}): React.JSX.Element {
  const { catalog, state, home, report, resolve, say } = useTill()
  const { t, count, money } = useFrame()
  const [text, setText] = useState(pane.text ?? '')
  const [category, setCategory] = useState<number>()
  const { quantity, code } = parseEntry(text)
  const { rows, total } = catalog.search(code, SHOWN, category)
  const stock = useAvailability(rows)
  const categories = catalog.browse()
  useEffect(() => {
    catalog.sync().catch(report)
  }, [catalog, report])

  const inCart = (p: CatalogProduct): number =>
    (state.cart?.lines ?? []).filter((x) => x.productId === p.id && x.lineKind === 'SALE').length
  const salesUnit = (p: CatalogProduct): string =>
    p.units.find((u) => u.unitOfMeasureId === p.salesUnitId)?.code ?? p.unitCode

  /** Typed over the cart: back to it. Browsing: the list stays for the next one. */
  function take(p: CatalogProduct): void {
    // Its number is a code the server reads as a scan, in the product's sales unit.
    if (!resolve(p.productNo, quantity)) return
    if (pane.typed) return home()
    setText('')
    say(t('added', { quantity: count(quantity), name: p.name }))
  }
  function enter(p: CatalogProduct | undefined): void {
    // A code scanned here is taken as it would be over the cart.
    if (code && catalog.find(code)) {
      resolve(code, quantity)
      return pane.typed ? home() : setText('')
    }
    if (p) return take(p)
    if (resolve(code, quantity)) home()
  }
  return (
    <ListView
      title={t('products')}
      heading={total > rows.length ? t('productsShown', { shown: rows.length, total }) : undefined}
      columns={[t('inStock'), t('price')]}
      ask={t('productSearch')}
      text={text}
      onText={(v) => (pane.typed && !v ? home() : setText(v))}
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
      onEnter={enter}
      footer={(p) => (
        <Big primary disabled={!p} onClick={() => p && take(p)}>
          {t('addToCart')}
          {quantity !== '1' && ` (${count(quantity)})`}
        </Big>
      )}
    >
      {(p) => (
        <>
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

export function CustomerList(): React.JSX.Element {
  const { state, store, home, report } = useTill()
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
  const choose = (customerId: number | null): void => {
    store.patch({ customerId }).then(home, report)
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
      onEnter={(c) => c && !stale && choose(c.id)}
      footer={(c) => (
        <Big primary disabled={!c || stale} onClick={() => c && choose(c.id)}>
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
              onClick={() => choose(null)}
            />
          </div>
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
    if (state.cart?.lines.length) return say(t('finishCartFirst'))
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
          <PrintOutcome state={print.state} />
        </>
      )}
    </ListView>
  )
}

/** A receipt's lines: Enter or a tap marks what comes back, the green button returns it. */
export function ReceiptList({ id }: { id: number }): React.JSX.Element {
  const { store, catalog, attempt, home, say } = useTill()
  const { t, money, count, date } = useFrame()
  const [text, setText] = useState('')
  /** What comes back, by line, in ten-thousandths as the quantities are. */
  const [picked, setPicked] = useState<Record<number, number>>({})
  const { data, error, isFetching } = useQuery({
    queryKey: ['pos', 'receipt', id],
    queryFn: () => posCall<ReceiptDetail>({ method: 'GET', path: `/pos/receipts/${id}` }),
    staleTime: 0,
    gcTime: 0
  })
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
        </>
      )}
    </ListView>
  )
}
