import { useState } from 'react'
import { ApiError } from '../api/client'
import type { FieldError } from '../api/types'
import { fromCents, isAmount, nextNotes, toCents, toWire, unsigned } from './cents'
import { Unreadable } from './cartPanes'
import { useFrame } from './frameContext'
import { BarInput, Big, Choice, Keys, PaneFrame, Tile } from './parts'
import { useTenderTypes } from './setup'
import type { PosText } from './texts'
import { useTill, type PrintState } from './tillContext'
import type { Cart, Checkout, Payment, TenderKind, TenderType } from './types'
import classes from './Till.module.css'

interface TenderField {
  key: 'reference' | 'bank' | 'cardLast4'
  label: PosText
}

/** What the cashier types with a tender (API_GUIDE 13m); the server checks it. */
const FIELDS: Partial<Record<TenderKind, TenderField[]>> = {
  CARD: [
    { key: 'reference', label: 'approvalCode' },
    { key: 'cardLast4', label: 'cardLast4' }
  ],
  CHEQUE: [
    { key: 'reference', label: 'chequeNumber' },
    { key: 'bank', label: 'bank' }
  ],
  ON_ACCOUNT: [{ key: 'reference', label: 'poNumber' }]
}
/** Tenders the server does not take yet (TENDER_NOT_SUPPORTED). */
const LATER: TenderKind[] = ['GIFT_CARD', 'STORE_CREDIT']

/** The amount first (all that is due unless typed), then how it is paid. */
export function PayPane(): React.JSX.Element {
  const { state, store, drawer, attempt, report, complete, say } = useTill()
  const { t, money } = useFrame()
  const tenders = useTenderTypes()
  const [typed, setTyped] = useState<string | null>(null)
  const [tender, setTender] = useState<TenderType | null>(null)
  const { checkout } = state
  if (!checkout) return <PaneFrame title={t('payment')}>{null}</PaneFrame>
  const { settled, balance } = checkout
  const refund = toCents(balance) < 0
  /** Settled, nothing is left to say which way the money went but what was paid. */
  const givenBack = toCents(checkout.paid) < 0
  const due = unsigned(balance)
  const cashDue = unsigned(checkout.cashDue)
  const type = (v: string): void => {
    if (isAmount(v)) setTyped(v)
  }
  /** Untouched, cash is what is due to the nickel. */
  const amountFor = (kind: TenderKind): string =>
    (typed === null ? null : toWire(typed)) ?? (kind === 'CASH' ? cashDue : due)

  function take(
    to: TenderType,
    amount: string,
    fields: Record<string, string> = {},
    refused?: (error: unknown) => boolean
  ): void {
    const key = crypto.randomUUID()
    attempt(
      `${t(refund ? 'refund' : 'payment')} ${money(amount)}: ${to.name}`,
      (approval) =>
        store.post('payments', { tenderTypeId: to.id, amount, ...fields }, { approval, key }),
      () => {
        setTyped(null)
        setTender(null)
      },
      refused
    )
  }

  if (tender) {
    return (
      <TenderPane
        tender={tender}
        amount={amountFor(tender.kind)}
        onOther={() => setTender(null)}
        onTake={(fields, refused) => take(tender, amountFor(tender.kind), fields, refused)}
      />
    )
  }
  const offered = (tenders.data ?? []).filter(
    (x) =>
      !LATER.includes(x.kind) &&
      (x.kind !== 'CASH' || drawer.hasCashDrawer) &&
      (!refund || x.mayRefund)
  )
  const cash = offered.find((x) => x.kind === 'CASH')
  const taken = checkout.payments.filter((p) => p.status === 'APPROVED')
  return (
    <PaneFrame
      title={t(refund ? 'refund' : 'payment')}
      footer={
        <Big primary disabled={!settled || state.busy} onClick={complete}>
          {settled ? t('complete') : `${t(refund ? 'toGiveBack' : 'leftToPay')} ${money(due)}`}
        </Big>
      }
    >
      {settled && (
        <BarInput
          label={t('paidEnter')}
          value=""
          onChange={() => undefined}
          onEnter={() => !state.busy && complete()}
        />
      )}
      <div className={classes.due} data-refund={refund || undefined} data-pos-due>
        <span>
          {settled
            ? t(toCents(checkout.change) > 0 ? 'change' : givenBack ? 'givenBack' : 'paid')
            : t(refund ? 'toGiveBack' : 'leftToPay')}
        </span>
        <b>
          {money(
            !settled
              ? due
              : toCents(checkout.change) > 0
                ? checkout.change
                : unsigned(checkout.paid)
          )}
        </b>
      </div>
      {taken.length > 0 && (
        <div>
          {taken.map((p) => (
            <PaymentRow
              key={p.id}
              payment={p}
              onVoid={() => store.post(`payments/${p.id}/void`).catch(report)}
            />
          ))}
        </div>
      )}
      {tenders.error && <Unreadable error={tenders.error} />}
      {!settled && (
        <>
          <BarInput
            key={due}
            select
            label={t(refund ? 'amountToGiveBack' : 'amountThenTender')}
            value={typed ?? due}
            onChange={type}
            onEnter={() => say(t('chooseTender'))}
          />
          <Keys
            value={typed ?? due}
            fresh={typed === null}
            onChange={type}
            side={
              cash &&
              !refund &&
              nextNotes(toCents(cashDue)).map((n) => (
                <Tile
                  key={n}
                  label={money(fromCents(n))}
                  value={cash.name}
                  disabled={state.busy}
                  onClick={() => take(cash, fromCents(n))}
                />
              ))
            }
          />
          <div className={classes.tiles3}>
            {offered.map((x) => (
              <Tile
                key={x.id}
                label={x.name}
                disabled={state.busy || (x.kind === 'ON_ACCOUNT' && !state.cart?.customerId)}
                onClick={() => (FIELDS[x.kind] ? setTender(x) : take(x, amountFor(x.kind)))}
              />
            ))}
          </div>
        </>
      )}
    </PaneFrame>
  )
}

function PaymentRow({
  payment: p,
  onVoid
}: {
  payment: Payment
  onVoid: () => void
}): React.JSX.Element {
  const { t, money } = useFrame()
  const detail = [p.reference, p.bank, p.cardLast4 && `**** ${p.cardLast4}`].filter(Boolean)
  return (
    <div className={classes.payment}>
      <span>
        {p.tenderType.name} <span className={classes.dim}>{detail.join(' - ')}</span>
      </span>
      <b>{money(p.amount)}</b>
      <button type="button" className={classes.back} onClick={onVoid}>
        {t('void')}
      </button>
    </div>
  )
}

/** What goes with the tender, one after the other in the input bar with Enter. */
function TenderPane({
  tender,
  amount,
  onOther,
  onTake
}: {
  tender: TenderType
  amount: string
  onOther: () => void
  onTake: (fields: Record<string, string>, refused: (error: unknown) => boolean) => void
}): React.JSX.Element {
  const { state } = useTill()
  const { t, money } = useFrame()
  const fields = FIELDS[tender.kind] ?? []
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [asking, setAsking] = useState(0)
  const [errors, setErrors] = useState<FieldError[]>([])
  const asked = fields[asking]
  const add = (): void => {
    if (state.busy) return
    onTake(
      Object.fromEntries(
        Object.entries(typed).flatMap(([k, v]) => (v.trim() ? [[k, v.trim()]] : []))
      ),
      (error) => {
        // Said beside the field it is about, and that field is asked again.
        const said = error instanceof ApiError ? (error.problem.errors ?? []) : []
        const at = fields.findIndex((f) => said.some((e) => e.field === f.key))
        if (at < 0) return false
        setErrors(said)
        setAsking(at)
        return true
      }
    )
  }
  return (
    <PaneFrame
      title={`${tender.name} ${money(amount)}`}
      footer={
        <div className={classes.pair}>
          <Big onClick={onOther}>{t('otherTender')}</Big>
          <Big primary disabled={state.busy} onClick={add}>
            {t(tender.kind === 'CARD' ? 'accept' : 'add')}
          </Big>
        </div>
      }
    >
      {tender.kind === 'CARD' && (
        <p className={classes.notice}>{t('keyOnTerminal', { amount: money(amount) })}</p>
      )}
      <BarInput
        key={asked.key}
        label={t(asked.label)}
        value={typed[asked.key] ?? ''}
        onChange={(v) => {
          setTyped({ ...typed, [asked.key]: v })
          setErrors(errors.filter((e) => e.field !== asked.key))
        }}
        onEnter={() => (asking < fields.length - 1 ? setAsking(asking + 1) : add())}
      />
      {fields.map((f, i) => (
        <Choice
          key={f.key}
          title={t(f.label)}
          end={typed[f.key]}
          active={i === asking}
          onClick={() => setAsking(i)}
        />
      ))}
      {fields.flatMap((f) =>
        errors
          .filter((e) => e.field === f.key)
          .map((e) => (
            <p key={f.key + e.code} className={classes.refused} role="alert">
              {t(f.label)}: {e.message}
            </p>
          ))
      )}
    </PaneFrame>
  )
}

/** After a sale: the change to hand back, the receipt, and the next customer. */
export function DonePane({
  cart,
  checkout
}: {
  cart: Cart
  checkout: Checkout
}): React.JSX.Element {
  const { home, print } = useTill()
  const { t, money } = useFrame()
  const no = cart.receiptNo ?? ''
  const printing = print.state.status === 'printing'
  const givenBack = toCents(checkout.paid) < 0
  const next = (): void => {
    print.clear()
    home()
  }
  return (
    <section
      className={classes.pane}
      aria-label={t(givenBack ? 'refundComplete' : 'saleComplete')}
      data-pos-done
    >
      <div className={classes.paneBody}>
        <BarInput
          label={t('nextCustomer')}
          value=""
          placeholder={t('enterToGoOn')}
          onChange={() => undefined}
          onEnter={next}
        />
        <h2 className={classes.doneTitle}>{t(givenBack ? 'refundComplete' : 'saleComplete')}</h2>
        <div className={classes.due}>
          <span>{t(givenBack ? 'givenBack' : 'change')}</span>
          <b>{money(givenBack ? unsigned(checkout.paid) : checkout.change)}</b>
        </div>
        <h3 className={classes.heading}>
          {t('receipt')} {no}
        </h3>
        <PrintOutcome state={print.state} />
        <div className={classes.tiles2}>
          <Tile
            label={t('printAgain')}
            disabled={printing}
            onClick={() => print.copy(cart.id, no)}
          />
          <Tile
            label={t('giftReceipt')}
            disabled={printing}
            onClick={() => print.copy(cart.id, no, true)}
          />
        </div>
      </div>
      <footer className={classes.paneFooter}>
        <Big primary onClick={next}>
          {t('nextCustomer')} <small>F9</small>
        </Big>
      </footer>
    </section>
  )
}

/** Where the paper is; when none came out, what it says. */
export function PrintOutcome({ state }: { state: PrintState }): React.JSX.Element | null {
  const { t } = useFrame()
  switch (state.status) {
    case 'none':
      return null
    case 'printing':
      return <p className={classes.notice}>{t('printing')}</p>
    case 'printed':
      return <p className={classes.notice}>{t('printSent', { printer: state.printer })}</p>
    case 'failed':
      return (
        <>
          {state.error === null ? (
            <p className={classes.notice}>{t('printNone')}</p>
          ) : (
            <>
              <p className={classes.refused} role="alert">
                {t('printFailed', { error: state.error })}
              </p>
              <Big onClick={state.again}>{t('printRetry')}</Big>
            </>
          )}
          <pre className={classes.paper}>{state.plain}</pre>
        </>
      )
  }
}
