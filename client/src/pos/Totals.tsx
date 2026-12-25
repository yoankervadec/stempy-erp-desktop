import { useFrame } from './frameContext'
import { toCents } from './cents'
import { useTaxExemptions } from './setup'
import { useTill } from './tillContext'
import { productLines } from './types'
import classes from './Till.module.css'

/** What the server's last answer adds up to; dimmed while a change is on its way. */
export function Totals(): React.JSX.Element {
  const { state } = useTill()
  const { t, money } = useFrame()
  const { cart, checkout } = state
  const exemptions = useTaxExemptions().data
  const exempt = cart?.taxExemptionCode
  const taxes = [
    { name: t('taxGst'), value: cart?.gstAmount },
    { name: t('taxHst'), value: cart?.hstAmount },
    { name: t('taxQst'), value: cart?.qstAmount },
    { name: t('taxPst'), value: cart?.pstAmount }
  ]
  const discounts = [
    { name: t('lineDiscount'), value: cart?.lineDiscountTotal },
    { name: t('cartDiscount'), value: cart?.orderDiscountTotal }
  ]
  const paid = !!checkout && toCents(checkout.paid) !== 0
  const pending = state.busy || state.pending.length > 0
  return (
    <div className={classes.totals} data-pending={pending || undefined} data-pos-totals>
      <dl className={classes.breakdown}>
        {discounts
          .filter((x) => x.value && toCents(x.value) !== 0)
          .map((x) => (
            <Row key={x.name} name={x.name} value={money(`-${x.value}`)} />
          ))}
        <Row name={t('subtotal')} value={money(cart?.subtotal ?? '0')} />
        {taxes
          .filter((x) => x.value && toCents(x.value) !== 0)
          .map((x) => (
            <Row key={x.name} name={x.name} value={money(x.value ?? '0')} />
          ))}
        {exempt != null && (
          <Row
            name={t('taxExempt')}
            value={exemptions?.find((x) => x.code === exempt)?.name ?? exempt}
          />
        )}
      </dl>
      <dl className={classes.breakdown}>
        <Row name={t('items')} value={String(productLines(cart).length)} />
        {paid && (
          <>
            <Row name={t('total')} value={money(checkout.total)} />
            <Row name={t('paid')} value={money(checkout.paid)} />
          </>
        )}
      </dl>
      <div className={classes.total}>
        <span>{paid ? t('balance') : t('total')}</span>
        <b>{money(checkout ? (paid ? checkout.balance : checkout.total) : '0')}</b>
      </div>
    </div>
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
