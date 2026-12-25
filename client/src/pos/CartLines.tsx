import { useEffect, useRef } from 'react'
import type { FieldError } from '../api/types'
import { toCents } from './cents'
import { useFrame } from './frameContext'
import { Big, Tag } from './parts'
import { useTill } from './tillContext'
import { paymentLines, productLines, type CartLine, type PaymentLine } from './types'
import classes from './Till.module.css'

/** The cart's products, what was brought back apart, the scans not in it (yet), then what was paid. */
export function CartLines({
  cursor,
  onOpen
}: {
  cursor: number | null
  onOpen: (id: number) => void
}): React.JSX.Element {
  const { state, store, open } = useTill()
  const { t, count, money } = useFrame()
  const lines = productLines(state.cart)
  const payments = paymentLines(state.cart)
  const { pending, rejected } = state
  const onAccount = state.cart?.accountPayment ?? null
  if (
    onAccount === null &&
    lines.length + payments.length + pending.length + rejected.length === 0
  ) {
    return (
      <div className={classes.empty}>
        <p>{t('emptyCart')}</p>
        <div className={classes.pair}>
          <Big onClick={() => open({ name: 'find', kind: 'held' })}>{t('held')}</Big>
          <Big onClick={() => open({ name: 'find', kind: 'receipt' })}>{t('receipts')}</Big>
        </div>
      </div>
    )
  }
  const sold = lines.filter((x) => x.lineKind === 'SALE')
  const back = lines.filter((x) => x.lineKind === 'RETURN')
  const adjusted = lines.filter((x) => x.lineKind === 'PRICE_ADJUSTMENT')
  const row = (x: CartLine): React.JSX.Element => (
    <LineRow
      key={x.id}
      line={x}
      warnings={state.warnings.filter((w) => w.field.startsWith(`lines[${lines.indexOf(x)}]`))}
      selected={x.id === cursor}
      onOpen={() => onOpen(x.id)}
    />
  )
  return (
    <div className={classes.lines} data-pos-cart>
      {onAccount !== null && (
        <div className={classes.line} data-paid>
          <span />
          <span className={classes.what}>
            <span className={classes.name}>{t('accountPayment')}</span>
          </span>
          <span />
          <span className={classes.lineTotal}>
            <b>{money(onAccount)}</b>
          </span>
        </div>
      )}
      {sold.map(row)}
      {back.length > 0 && <h3 className={classes.group}>{t('broughtBack')}</h3>}
      {back.map(row)}
      {adjusted.length > 0 && <h3 className={classes.group}>{t('priceAdjustments')}</h3>}
      {adjusted.map(row)}
      {pending.map((p) => (
        <div key={p.key} className={classes.line} data-pending>
          <span className={classes.qty}>{count(p.quantity)}</span>
          <span className={classes.what}>
            <span className={classes.name}>{p.name ?? p.code}</span>
          </span>
          <span />
          <span className={classes.lineTotal}>...</span>
        </div>
      ))}
      {rejected.map((r) => (
        <button
          key={r.key}
          type="button"
          className={classes.line}
          data-rejected
          onClick={() => store.dismiss(r.key)}
        >
          <span className={classes.qty}>{count(r.quantity)}</span>
          <span className={classes.what}>
            <span className={classes.name}>{r.name ?? r.code}</span>
            <span className={classes.tags}>
              <Tag warn>{r.message}</Tag>
              <span>{t('dismiss')}</span>
            </span>
          </span>
        </button>
      ))}
      {payments.length > 0 && <h3 className={classes.group}>{t('payments')}</h3>}
      {payments.map((x) => (
        <PaidRow key={x.id} line={x} />
      ))}
    </div>
  )
}

/** Shown only: a payment is voided or called off from the payment pane. */
function PaidRow({ line }: { line: PaymentLine }): React.JSX.Element {
  const { state } = useTill()
  const { t, money } = useFrame()
  const tender = state.checkout?.payments.find((p) => p.id === line.id)?.tenderType
  return (
    <div className={classes.line} data-paid>
      <span />
      <span className={classes.what}>
        <span className={classes.name}>
          {tender?.kind === 'CARD' ? t('card') : line.description}
        </span>
        <span className={classes.tags}>
          {line.paymentStatus === 'PENDING' && <Tag>{t('onTerminal')}</Tag>}
          {line.paymentReference && <span>{line.paymentReference}</span>}
          {line.cardLast4 && <span>**** {line.cardLast4}</span>}
        </span>
      </span>
      <span />
      <span className={classes.lineTotal}>
        <b>{money(line.paymentAmount)}</b>
      </span>
    </div>
  )
}

function LineRow({
  line,
  warnings,
  selected,
  onOpen
}: {
  line: CartLine
  warnings: FieldError[]
  selected: boolean
  onOpen: () => void
}): React.JSX.Element {
  const { catalog } = useTill()
  const { t, money, count, date } = useFrame()
  const row = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // In braces: scrollIntoView answers a promise, which an effect may not return.
    if (selected) void row.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  const product = catalog.get(line.productId)
  const unit = product?.units.find((u) => u.unitOfMeasureId === line.unitOfMeasureId)
  const taken = line.lineKind !== 'SALE'
  const adjusted = line.lineKind === 'PRICE_ADJUSTMENT'
  // An adjustment's price is the drop of one unit, not a price of its own.
  const overridden =
    !adjusted && line.listPrice !== null && toCents(line.listPrice) !== toCents(line.unitPrice)
  return (
    <button
      ref={row}
      type="button"
      className={classes.line}
      data-selected={selected || undefined}
      data-return={taken || undefined}
      onClick={onOpen}
    >
      <span className={classes.qty}>
        {count(taken && !adjusted ? `-${line.quantity}` : line.quantity)}
      </span>
      <span className={classes.what}>
        <span className={classes.name}>{line.description}</span>
        <span className={classes.tags}>
          {product && <span>{product.productNo}</span>}
          {(unit?.code ?? product?.unitCode) && <span>{unit?.code ?? product?.unitCode}</span>}
          {warnings.map((w) => (
            <Tag key={w.field + w.code} warn>
              {w.message}
            </Tag>
          ))}
          {line.discountPercent !== null && <Tag>-{count(line.discountPercent)} %</Tag>}
          {line.discountAmount !== null && <Tag>{money(`-${line.discountAmount}`)}</Tag>}
          {line.lineKind === 'RETURN' && line.returnOfLineId == null && <Tag>{t('noReceipt')}</Tag>}
          {line.priceDate != null && <Tag>{t('priceOf', { date: date(line.priceDate) })}</Tag>}
          {line.approvedByEmployeeId !== null && <Tag strong>{t('approvedTag')}</Tag>}
        </span>
      </span>
      <span className={classes.unit}>
        {overridden && <s>{money(line.listPrice ?? '0')} </s>}
        {money(adjusted ? `-${line.unitPrice}` : line.unitPrice)}
      </span>
      <span className={classes.lineTotal}>
        <b>{money(line.lineAmount)}</b>
      </span>
    </button>
  )
}
