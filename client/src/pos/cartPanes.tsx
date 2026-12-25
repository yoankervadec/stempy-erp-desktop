import { DatePicker } from '@mantine/dates'
import 'dayjs/locale/fr'
import { useState } from 'react'
import { addDays, firstDayOfWeek, numericDate, parseDate } from '../platform/dateFormat'
import { useLanguage } from '../platform/meta'
import { todayInZone } from '../platform/timeZone'
import { useAsked, type AskedField } from './askFields'
import { isAmount, plain, step, toCents, toWire } from './cents'
import { useFrame } from './frameContext'
import { NumberButton, NumberField, NumberPad } from './NumberPad'
import { AskFields, BarInput, Big, PaneFrame, Tile } from './parts'
import { useReason, useReasons, useSalesStaff, useTaxExemptions } from './setup'
import { fixedQuantity, heldByPayment, useTill } from './tillContext'
import {
  NO_EXEMPTION,
  productLines,
  type Approval,
  type CartLine,
  type TaxExemptionType
} from './types'
import classes from './Till.module.css'
import { messageOf } from './wire'

/** The actions on the cart as a whole: what the right side shows when nothing else is open. */
export function HomePane({ onHold }: { onHold: () => void }): React.JSX.Element {
  const { state, store, open, report, say } = useTill()
  const { t, money, count } = useFrame()
  const { cart, checkout } = state
  const staff = useSalesStaff().data
  const exemptions = useTaxExemptions().data
  const exempt = cart?.taxExemptionCode ?? null
  const empty = productLines(cart).length === 0
  const paying = heldByPayment(checkout) !== null
  /** Nothing on it changes: it is refunded, or given up. */
  const locked = cart?.postVoidOfId != null || cart?.accountPayment != null
  const due = checkout?.balance ?? '0'
  const refund = toCents(due) < 0
  const discount =
    cart?.discountPercent != null
      ? `-${count(cart.discountPercent)} %`
      : cart?.discountAmount != null
        ? money(`-${cart.discountAmount}`)
        : undefined
  function giveUp(): void {
    if (paying) return say(t('voidPaymentsFirst'))
    if (!empty) return open({ name: 'void' })
    // Nothing on it but a customer or a note: no reason is asked.
    store.post('void').catch(report)
  }
  return (
    <section className={classes.pane} aria-label={t('actions')}>
      <div className={classes.paneBody}>
        {locked && (
          <p className={classes.notice}>
            {t(cart?.accountPayment != null ? 'accountPaymentAlone' : 'postVoidLocked')}
          </p>
        )}
        <div className={classes.tiles3}>
          <Tile
            label={t('discount')}
            value={discount}
            active={!!discount}
            hotkey="F6"
            disabled={empty || locked}
            onClick={() => open({ name: 'discount' })}
          />
          <Tile
            label={t('note')}
            value={cart?.note ?? undefined}
            active={!!cart?.note}
            disabled={locked}
            onClick={() => open({ name: 'note' })}
          />
          {(exempt !== null || !!exemptions?.length) && (
            <Tile
              label={t('taxExempt')}
              value={
                exempt === null
                  ? undefined
                  : (exemptions?.find((x) => x.code === exempt)?.name ?? exempt)
              }
              active={exempt !== null}
              disabled={locked}
              onClick={() => open({ name: 'tax' })}
            />
          )}
          <Tile
            label={t('salesperson')}
            value={
              // Someone who left the store since is not in the list.
              cart
                ? (staff?.find((x) => x.id === cart.salesStaffId)?.name ??
                  cart._refs?.salesStaffId?.subtitle ??
                  undefined)
                : undefined
            }
            active={cart !== null && cart.salesStaffId !== cart.openedByEmployeeId}
            disabled={locked}
            onClick={() => open({ name: 'staff' })}
          />
          <Tile label={t('hold')} hotkey="F8" disabled={empty || locked} onClick={onHold} />
          <Tile danger label={t('void')} disabled={!cart} onClick={giveUp} />
        </div>
        <h3 className={classes.heading}>{t('find')}</h3>
        <div className={classes.tiles3}>
          <Tile
            label={t('products')}
            hotkey="F1"
            disabled={locked}
            onClick={() => open({ name: 'products' })}
          />
          <Tile
            label={t('held')}
            hotkey="F3"
            disabled={locked}
            onClick={() => open({ name: 'find' })}
          />
          <Tile
            label={t('returnTile')}
            disabled={locked}
            onClick={() => open({ name: 'find', kind: 'receipt' })}
          />
        </div>
        <h3 className={classes.heading}>{t('till')}</h3>
        <div className={classes.tiles2}>
          <Tile
            label={t('drawerAndReports')}
            disabled={locked}
            onClick={() => open({ name: 'drawer' })}
          />
          <Tile
            label={t('accountPayment')}
            disabled={locked}
            onClick={() =>
              empty
                ? open({ name: cart?.customerId ? 'profile' : 'customer', paying: true })
                : say(t('finishCartFirst'))
            }
          />
        </div>
      </div>
      <footer className={classes.paneFooter}>
        <button
          type="button"
          className={classes.pay}
          data-primary
          // What is still on its way is not in the total yet.
          disabled={(empty && cart?.accountPayment == null) || state.busy}
          onClick={() => open({ name: 'pay' })}
        >
          <span>
            {t(refund ? 'refund' : 'pay')} <small>F9</small>
          </span>
          <b>{money(due.replace('-', ''))}</b>
        </button>
      </footer>
    </section>
  )
}

/** Returning more may take a supervisor, as bringing it back did. */
function useSetQuantity(line: CartLine): (quantity: string) => void {
  const { attempt, store } = useTill()
  const { count } = useFrame()
  return (quantity) =>
    attempt(`${line.description}: ${count(quantity)}`, (approval) =>
      store.patchLine(line.id, { quantity }, approval)
    )
}

export function QuantityPad({
  line,
  onClose
}: {
  line: CartLine
  onClose: () => void
}): React.JSX.Element {
  const { t } = useFrame()
  const set = useSetQuantity(line)
  const now = plain(line.quantity)
  return (
    <NumberPad
      title={t('quantity')}
      detail={line.description}
      kind="quantity"
      positive
      value={now}
      onDone={(quantity) => {
        onClose()
        if (quantity !== now) set(quantity)
      }}
      onClose={onClose}
    />
  )
}

/** The selected line: its quantity, and a tile for everything else about it. */
export function LinePane({ line }: { line: CartLine }): React.JSX.Element {
  const { store, catalog, open, home, askQuantity, report } = useTill()
  const { t, money, count, date } = useFrame()
  const set = useSetQuantity(line)
  const sale = line.lineKind === 'SALE'
  const why = fixedQuantity(line)
  const fixed = why !== null
  const units = catalog.get(line.productId)?.units.filter((u) => u.isEnabled) ?? []
  const less = step(line.quantity, -1)
  const more = step(line.quantity, 1)
  return (
    <PaneFrame
      title={line.description}
      footer={
        <Big primary onClick={home}>
          {t('done')}
        </Big>
      }
    >
      <div className={classes.amountLine}>
        <Big onClick={() => less && set(less)} disabled={fixed || less === null}>
          -
        </Big>
        <NumberButton
          label={`${t('changeQuantity')} (F4)`}
          shown={count(line.quantity)}
          disabled={fixed}
          onClick={() => askQuantity(line.id)}
        />
        <Big onClick={() => more && set(more)} disabled={fixed}>
          +
        </Big>
      </div>
      {why && <p className={classes.notice}>{t(why)}</p>}
      {sale && !fixed && units.length > 1 && (
        <>
          <h3 className={classes.heading}>{t('unit')}</h3>
          <div className={classes.tiles4}>
            {units.map((u) => (
              <Tile
                key={u.unitOfMeasureId}
                label={u.code}
                active={u.unitOfMeasureId === line.unitOfMeasureId}
                onClick={() =>
                  store.patchLine(line.id, { unitOfMeasureId: u.unitOfMeasureId }).catch(report)
                }
              />
            ))}
          </div>
        </>
      )}
      <div className={classes.tiles3}>
        <Tile
          label={t('price')}
          value={money(line.unitPrice)}
          disabled={!sale}
          onClick={() => open({ name: 'price', id: line.id })}
        />
        <Tile
          label={t('discount')}
          value={
            line.discountPercent !== null
              ? `-${count(line.discountPercent)} %`
              : line.discountAmount !== null
                ? money(`-${line.discountAmount}`)
                : t('none')
          }
          disabled={!sale}
          onClick={() => open({ name: 'lineDiscount', id: line.id })}
        />
        <Tile
          label={t('pastPrice')}
          value={line.priceDate != null ? date(line.priceDate) : undefined}
          active={line.priceDate != null}
          disabled={!sale}
          onClick={() => open({ name: 'pastPrice', id: line.id })}
        />
        <Tile
          danger
          label={t('remove')}
          onClick={() => store.patchLine(line.id, null).then(home, report)}
        />
      </div>
    </PaneFrame>
  )
}

/** Why something is done: the server's enabled reasons of one kind. */
export function Reasons({
  kind,
  value,
  onChange
}: {
  kind: string
  value: string | null
  onChange: (code: string) => void
}): React.JSX.Element {
  const { t } = useFrame()
  const { data, error } = useReasons(kind)
  return (
    <>
      <h3 className={classes.heading}>{t('reason')}</h3>
      {error && <Unreadable error={error} />}
      {data?.length === 0 && <p className={classes.notice}>{t('reasonNone')}</p>}
      <div className={classes.tiles2}>
        {data?.map((r) => (
          <Tile
            key={r.code}
            label={r.name}
            active={r.code === value}
            onClick={() => onChange(r.code)}
          />
        ))}
      </div>
    </>
  )
}

/** A list that could not be read: the server's words, where it would be. */
export function Unreadable({ error }: { error: unknown }): React.JSX.Element {
  return (
    <p className={classes.refused} role="alert">
      {messageOf(error)}
    </p>
  )
}

export function PricePane({ line }: { line: CartLine }): React.JSX.Element {
  const { store, back, attempt } = useTill()
  const { t, money } = useFrame()
  const [typed, setTyped] = useState<string | null>(null)
  const [reason, setReason] = useReason('PRICE_OVERRIDE', line.priceOverrideReasonCode)
  const shown = typed ?? plain(line.unitPrice)
  const type = (v: string): void => {
    if (isAmount(v)) setTyped(v)
  }
  const apply = (): void => {
    const unitPrice = toWire(shown)
    if (unitPrice === null) return
    attempt(
      `${line.description}: ${money(unitPrice)}`,
      (approval) =>
        store.patchLine(line.id, { unitPrice, priceOverrideReasonCode: reason }, approval),
      back
    )
  }
  return (
    <PaneFrame
      title={t('unitPrice')}
      footer={
        <Big primary onClick={apply} disabled={toWire(shown) === null}>
          {t('apply')}
        </Big>
      }
    >
      <BarInput select label={t('newUnitPrice')} value={shown} onChange={type} onEnter={apply} />
      {line.listPrice !== null && (
        <p className={classes.notice}>{t('listPrice', { amount: money(line.listPrice) })}</p>
      )}
      <NumberField
        label={t('newUnitPrice')}
        shown={money(toWire(shown) ?? '0')}
        kind="amount"
        value={shown}
        onDone={setTyped}
      />
      {line.priceOverrideReasonCode !== null && (
        <Big
          onClick={() =>
            attempt(
              t('backToList'),
              (approval) => store.patchLine(line.id, { priceOverrideReasonCode: null }, approval),
              back
            )
          }
        >
          {t('backToList')}
        </Big>
      )}
      <Reasons kind="PRICE_OVERRIDE" value={reason} onChange={setReason} />
    </PaneFrame>
  )
}

/** The price of an earlier day, promised in an ad or a quote: the day, and why. */
export function PastPricePane({ line }: { line: CartLine }): React.JSX.Element {
  const { store, back, attempt } = useTill()
  const { t, date } = useFrame()
  const language = useLanguage()
  const today = todayInZone()
  const yesterday = addDays(today, -1)
  const [typed, setTyped] = useState(line.priceDate != null ? numericDate(line.priceDate) : '')
  const [reason, setReason] = useReason('PAST_PRICE', line.priceDateReasonCode)
  const day = parseDate(typed, today)
  const pick = (d: string): void => setTyped(numericDate(d))
  const apply = (): void => {
    if (day === null) return
    attempt(
      `${line.description}: ${t('priceOf', { date: date(day) })}`,
      (approval) =>
        store.patchLine(line.id, { priceDate: day, priceDateReasonCode: reason }, approval),
      back
    )
  }
  return (
    <PaneFrame
      title={t('pastPrice')}
      footer={
        <Big primary onClick={apply} disabled={day === null || reason === null}>
          {t('apply')}
        </Big>
      }
    >
      <BarInput
        select
        label={t('pastPriceDate')}
        value={typed}
        placeholder={numericDate(yesterday)}
        onChange={setTyped}
        onEnter={apply}
        // Down is the day after, up the day before.
        onMove={(step) => pick(day === null ? yesterday : addDays(day, step))}
      />
      <p className={classes.notice}>
        {day === null ? t('pastPriceHint') : t('priceOf', { date: date(day) })}
      </p>
      {line.priceDate != null && (
        <Big
          onClick={() =>
            attempt(
              t('priceToday'),
              (approval) =>
                store.patchLine(line.id, { priceDate: null, priceDateReasonCode: null }, approval),
              back
            )
          }
        >
          {t('priceToday')}
        </Big>
      )}
      <div className={classes.calendar}>
        <DatePicker
          key={day ?? ''}
          size="lg"
          locale={language}
          firstDayOfWeek={firstDayOfWeek(language)}
          maxDate={yesterday}
          defaultDate={day ?? yesterday}
          value={day}
          onChange={(d) => d && pick(d)}
        />
      </div>
      <Reasons kind="PAST_PRICE" value={reason} onChange={setReason} />
    </PaneFrame>
  )
}

/** A discount, of a line or (without one) of the whole cart. */
export function DiscountPane({ line }: { line?: CartLine }): React.JSX.Element {
  const { store, state, back, attempt } = useTill()
  const { t, money } = useFrame()
  const on = line ?? state.cart
  const [kind, setKind] = useState<'percent' | 'amount'>(
    on?.discountAmount != null ? 'amount' : 'percent'
  )
  const stored = (kind === 'percent' ? on?.discountPercent : on?.discountAmount) ?? ''
  const [typed, setTyped] = useState<string | null>(null)
  const [reason, setReason] = useReason('DISCOUNT', on?.discountReasonCode)
  const title = t(line ? 'lineDiscount' : 'cartDiscount')
  const shown = typed ?? plain(stored)
  const type = (v: string): void => {
    if (isAmount(v)) setTyped(v)
  }
  const apply = (as: string): void => {
    const value = toWire(as)
    const off = value !== null && toCents(value) > 0 ? value : null
    const change = {
      discountPercent: kind === 'percent' ? off : null,
      discountAmount: kind === 'amount' ? off : null,
      discountReasonCode: off && reason
    }
    const send = (approval?: Approval): Promise<unknown> =>
      line ? store.patchLine(line.id, change, approval) : store.patch(change, approval)
    const what = off === null ? t('none') : kind === 'percent' ? `-${off} %` : money(`-${off}`)
    attempt(`${line?.description ?? t('cart')}: ${what}`, send, back)
  }
  return (
    <PaneFrame
      title={title}
      footer={
        <Big primary onClick={() => apply(shown)}>
          {t('apply')}
        </Big>
      }
    >
      <div className={classes.segments}>
        {(['percent', 'amount'] as const).map((k) => (
          <Tile
            key={k}
            label={t(k)}
            active={kind === k}
            onClick={() => {
              setKind(k)
              setTyped(null)
            }}
          />
        ))}
      </div>
      <BarInput
        key={kind}
        select
        label={`${title} (${kind === 'percent' ? '%' : '$'})`}
        value={shown}
        onChange={type}
        onEnter={() => apply(shown)}
      />
      {line && <p className={classes.notice}>{line.description}</p>}
      <NumberField
        key={`${kind}-pad`}
        label={t(kind)}
        shown={kind === 'percent' ? `${shown || '0'} %` : money(toWire(shown) ?? '0')}
        kind="amount"
        value={shown}
        onDone={setTyped}
      />
      <div className={classes.tiles4}>
        {(kind === 'percent' ? ['5', '10', '15', '0'] : ['10', '25', '50', '0']).map((v) => (
          <Tile
            key={v}
            label={v === '0' ? t('none') : kind === 'percent' ? `${v} %` : `${v} $`}
            onClick={() => (v === '0' ? apply(v) : setTyped(v))}
          />
        ))}
      </div>
      <Reasons kind="DISCOUNT" value={reason} onChange={setReason} />
    </PaneFrame>
  )
}

export function NotePane({ value }: { value: string }): React.JSX.Element {
  const { store, back, report } = useTill()
  const { t } = useFrame()
  const [note, setNote] = useState(value)
  const apply = (): void => {
    store.patch({ note: note.trim() || null }).then(back, report)
  }
  return (
    <PaneFrame
      title={t('cartNote')}
      footer={
        <Big primary onClick={apply}>
          {t('apply')}
        </Big>
      }
    >
      <BarInput label={t('cartNote')} value={note} onChange={setNote} onEnter={apply} />
      <p className={classes.notice}>{note || t('noteHint')}</p>
    </PaneFrame>
  )
}

/** The taxes not charged: which kind, then the card's number and whose it is. */
export function TaxPane(): React.JSX.Element {
  const { store, state, back, report, say } = useTill()
  const { t } = useFrame()
  const { data, error } = useTaxExemptions()
  const stored = state.cart?.taxExemptionCode ?? null
  const [code, setCode] = useState(stored)
  const [cursor, setCursor] = useState(0)
  const types = data ?? []
  const type = types.find((x) => x.code === code)
  const active = Math.min(cursor, types.length - 1)
  const kinds = (
    <>
      {error && <Unreadable error={error} />}
      <div className={classes.tiles2}>
        {types.map((x, i) => (
          <Tile
            key={x.code}
            label={x.name}
            active={type ? x === type : i === active}
            onClick={() => setCode(x.code)}
          />
        ))}
        {stored !== null && (
          <Tile
            label={t('taxCharged')}
            onClick={() => store.patch(NO_EXEMPTION).then(back, report)}
          />
        )}
      </div>
    </>
  )
  if (type) return <ExemptionPane key={type.code} type={type} kinds={kinds} />
  return (
    <PaneFrame title={t('taxExempt')}>
      <BarInput
        label={t('chooseExemption')}
        value=""
        placeholder={t('arrowsEnter')}
        onChange={() => say(t('chooseExemption'))}
        onEnter={() => types[active] && setCode(types[active].code)}
        onMove={(by) => setCursor(Math.max(0, Math.min(active + by, types.length - 1)))}
      />
      {kinds}
    </PaneFrame>
  )
}

const EXEMPTION: AskedField[] = [
  { key: 'taxExemptionNumber', label: 'taxNumber' },
  { key: 'taxExemptionHolder', label: 'taxHolder' }
]

function ExemptionPane({
  type,
  kinds
}: {
  type: TaxExemptionType
  kinds: React.ReactNode
}): React.JSX.Element {
  const { store, state, back, report } = useTill()
  const { t } = useFrame()
  const { cart } = state
  const on = cart?.taxExemptionCode === type.code ? cart : null
  const asked = useAsked(
    EXEMPTION,
    {
      taxExemptionNumber: on?.taxExemptionNumber ?? '',
      taxExemptionHolder: on?.taxExemptionHolder ?? ''
    },
    // Not every kind has a number: it may still be tapped.
    type.numberRequired ? 0 : 1
  )
  function apply(): void {
    if (state.busy) return
    const { taxExemptionNumber, taxExemptionHolder } = asked.typed
    store
      .patch({
        taxExemptionCode: type.code,
        taxExemptionNumber: taxExemptionNumber.trim() || null,
        taxExemptionHolder: taxExemptionHolder.trim() || null
      })
      .then(back, (error: unknown) => {
        if (!asked.refuse(error)) report(error)
      })
  }
  return (
    <PaneFrame
      title={t('taxExempt')}
      footer={
        <Big primary disabled={state.busy} onClick={apply}>
          {t('apply')}
        </Big>
      }
    >
      {kinds}
      <AskFields asked={asked} onDone={apply} />
      <p className={classes.notice}>{t('taxExemptHint')}</p>
    </PaneFrame>
  )
}

/** Giving up a cart with lines: a reason, and an approval if the cashier needs one. */
export function VoidPane(): React.JSX.Element {
  const { store, state, attempt, home, say } = useTill()
  const { t, money } = useFrame()
  const [reason, setReason] = useReason('VOID')
  const lines = t('linesCount', { count: productLines(state.cart).length })
  return (
    <PaneFrame
      title={t('voidCart')}
      footer={
        <Big
          primary
          disabled={reason === null}
          onClick={() =>
            attempt(
              `${t('voidCart')}: ${lines}, ${money(state.checkout?.total ?? '0')}`,
              (approval) =>
                store.post('void', { reasonCode: reason }, { approval, versioned: true }),
              () => {
                home()
                say(t('cartVoided'))
              }
            )
          }
        >
          {t('voidCart')}
        </Big>
      }
    >
      <p className={classes.notice}>{t('voidHint')}</p>
      <Reasons kind="VOID" value={reason} onChange={setReason} />
    </PaneFrame>
  )
}
