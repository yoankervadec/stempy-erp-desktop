import { useState } from 'react'
import { isAmount, isQuantity, plain, step, toCents, toWire } from './cents'
import { useFrame } from './frameContext'
import { BarInput, Big, Keys, PaneFrame, Tile } from './parts'
import { useReason, useReasons } from './setup'
import { useTill } from './tillContext'
import type { Approval, CartLine } from './types'
import classes from './Till.module.css'
import { hasCode, messageOf } from './wire'

/** The actions on the cart as a whole: what the right side shows when nothing else is open. */
export function HomePane({ onHold }: { onHold: () => void }): React.JSX.Element {
  const { state, store, open, report, say } = useTill()
  const { t, money, count } = useFrame()
  const { cart, checkout } = state
  const empty = !cart || cart.lines.length === 0
  const paying = !!checkout?.payments.some((p) => p.status === 'APPROVED')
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
        <div className={classes.tiles3}>
          <Tile
            label={t('discount')}
            value={discount}
            active={!!discount}
            hotkey="F6"
            disabled={empty}
            onClick={() => open({ name: 'discount' })}
          />
          <Tile
            label={t('note')}
            value={cart?.note ?? undefined}
            active={!!cart?.note}
            onClick={() => open({ name: 'note' })}
          />
          <Tile label={t('hold')} hotkey="F8" disabled={empty} onClick={onHold} />
          <Tile danger label={t('void')} disabled={!cart} onClick={giveUp} />
        </div>
        <h3 className={classes.heading}>{t('find')}</h3>
        <div className={classes.tiles3}>
          <Tile label={t('products')} hotkey="F1" onClick={() => open({ name: 'products' })} />
          <Tile label={t('held')} hotkey="F3" onClick={() => open({ name: 'find' })} />
          <Tile label={t('returnTile')} onClick={() => open({ name: 'find', kind: 'receipt' })} />
        </div>
        <h3 className={classes.heading}>{t('till')}</h3>
        <div className={classes.tiles2}>
          <Tile label={t('drawerAndReports')} onClick={() => open({ name: 'drawer' })} />
        </div>
      </div>
      <footer className={classes.paneFooter}>
        <button
          type="button"
          className={classes.pay}
          data-primary
          // What is still on its way is not in the total yet.
          disabled={empty || state.busy}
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

/** The selected line: its quantity at hand, and a tile for everything else about it. */
export function LinePane({ line }: { line: CartLine }): React.JSX.Element {
  const { store, catalog, open, back, home, attempt, report } = useTill()
  const { t, money, count } = useFrame()
  const [typed, setTyped] = useState<string | null>(null)
  const sale = line.lineKind === 'SALE'
  const shown = typed ?? plain(line.quantity)
  const units = catalog.get(line.productId)?.units.filter((u) => u.isEnabled) ?? []
  const type = (v: string): void => {
    if (isQuantity(v)) setTyped(v)
  }
  /** Returning more may take a supervisor, as bringing it back did. */
  const set = (quantity: string, then?: () => void): void =>
    attempt(
      `${line.description}: ${count(quantity)}`,
      (approval) => store.patchLine(line.id, { quantity }, approval),
      () => {
        setTyped(null)
        then?.()
      }
    )
  const done = (): void => {
    const quantity = typed === null ? null : toWire(typed)
    if (quantity === null || quantity === plain(line.quantity)) back()
    else set(quantity, back)
  }
  const by = (n: 1 | -1): void => {
    const quantity = step(toWire(shown) ?? line.quantity, n)
    if (quantity) set(quantity)
  }
  return (
    <PaneFrame
      title={line.description}
      footer={
        <Big primary onClick={done}>
          {t('done')}
        </Big>
      }
    >
      <BarInput select label={t('quantity')} value={shown} onChange={type} onEnter={done} />
      <div className={classes.amountLine}>
        <Big onClick={() => by(-1)} disabled={step(toWire(shown) ?? '0', -1) === null}>
          -
        </Big>
        <div className={classes.amount}>
          <span className={classes.dim}>{t('quantity')}</span>
          <b>{shown}</b>
        </div>
        <Big onClick={() => by(1)}>+</Big>
      </div>
      <Keys value={shown} fresh={typed === null} onChange={type} />
      {sale && units.length > 1 && (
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

/** The store account's role does not read what the till needs: says so, and what to do. */
export function Unreadable({ error }: { error: unknown }): React.JSX.Element {
  const { t } = useFrame()
  return (
    <p className={classes.refused} role="alert">
      {messageOf(error)}
      {hasCode(error, 'PERMISSION_DENIED') && `. ${t('roleNoReads')}`}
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
      <Keys value={shown} fresh={typed === null} onChange={type} />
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
      <Keys value={shown} fresh={typed === null} onChange={type} />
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

/** Giving up a cart with lines: a reason, and an approval if the cashier needs one. */
export function VoidPane(): React.JSX.Element {
  const { store, state, attempt, home, say } = useTill()
  const { t, money } = useFrame()
  const [reason, setReason] = useReason('VOID')
  const lines = t('linesCount', { count: state.cart?.lines.length ?? 0 })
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
