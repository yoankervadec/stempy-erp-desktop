import { useEffect, useState } from 'react'
import { ApiError } from '../api/client'
import type { FieldError } from '../api/types'
import { fromCents, nextNotes, toCents, unsigned } from './cents'
import { Unreadable } from './cartPanes'
import { useFrame } from './frameContext'
import { NumberPad } from './NumberPad'
import { BarInput, Big, Choice, Figure, PaneFrame, Tile } from './parts'
import { useCardTerminal, useTenderTypes } from './setup'
import type { PosText } from './texts'
import { onTerminal, useTill, type PrintState } from './tillContext'
import type { Cart, Checkout, Payment, TenderKind, TenderType } from './types'
import classes from './Till.module.css'

interface TenderField {
  key: 'reference' | 'bank' | 'cardLast4'
  label: PosText
}

/** What the cashier types with a tender (API_GUIDE 13m); the server checks it. */
const FIELDS: Partial<Record<TenderKind, TenderField[]>> = {
  // On a standalone terminal only: `fieldsOf`.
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
/** How often the server is asked what the terminal answered. */
const ASK_MS = 1000
/** Tenders the server does not take yet (TENDER_NOT_SUPPORTED). */
const LATER: TenderKind[] = ['GIFT_CARD', 'STORE_CREDIT']

/** How it is paid, then how much in the pad: all that is due unless changed. */
export function PayPane(): React.JSX.Element {
  const { state, store, drawer, attempt, report, complete, say } = useTill()
  const { t, money } = useFrame()
  const tenders = useTenderTypes()
  const terminal = useCardTerminal()
  const [cursor, setCursor] = useState(0)
  /** The tender whose amount is asked. */
  const [asking, setAsking] = useState<TenderType | null>(null)
  /** The tender that wants more than an amount. */
  const [detailing, setDetailing] = useState<{ tender: TenderType; amount: string } | null>(null)
  const { checkout } = state
  if (!checkout) return <PaneFrame title={t('payment')}>{null}</PaneFrame>
  const pending = onTerminal(checkout)
  if (pending) return <TerminalPane key={pending.id} payment={pending} />
  const { settled, balance } = checkout
  const refund = toCents(balance) < 0
  /** Settled, nothing is left to say which way the money went but what was paid. */
  const givenBack = toCents(checkout.paid) < 0
  const due = unsigned(balance)
  const cashDue = unsigned(checkout.cashDue)
  /** Cash is due to the nickel. */
  const dueIn = (kind: TenderKind): string => (kind === 'CASH' ? cashDue : due)
  const nameOf = (x: TenderType): string => (x.kind === 'CARD' ? t('card') : x.name)

  /** What is typed after the amount; with a terminal, the server gets a card's from it. */
  const fieldsOf = (kind: TenderKind): TenderField[] | undefined =>
    kind === 'CARD' && terminal !== 'NONE' ? undefined : FIELDS[kind]

  function take(
    to: TenderType,
    amount: string,
    fields: Record<string, string> = {},
    refused?: (error: unknown) => boolean
  ): void {
    const key = crypto.randomUUID()
    attempt(
      `${t(refund ? 'refund' : 'payment')} ${money(amount)}: ${nameOf(to)}`,
      (approval) =>
        store.post('payments', { tenderTypeId: to.id, amount, ...fields }, { approval, key }),
      () => setDetailing(null),
      refused
    )
  }

  function answer(to: TenderType, amount: string): void {
    setAsking(null)
    if (fieldsOf(to.kind)) setDetailing({ tender: to, amount })
    else take(to, amount)
  }

  if (detailing) {
    const { tender, amount } = detailing
    return (
      <TenderPane
        tender={tender}
        amount={amount}
        onOther={() => setDetailing(null)}
        onTake={(fields, refused) => take(tender, amount, fields, refused)}
      />
    )
  }
  const offered = (tenders.data ?? [])
    .filter(
      (x) =>
        !LATER.includes(x.kind) &&
        // An account is not paid by charging it.
        (x.kind !== 'ON_ACCOUNT' || state.cart?.accountPayment == null) &&
        (x.kind !== 'CASH' || drawer.hasCashDrawer) &&
        (!refund || x.mayRefund)
    )
    // One button for every card, taken as the first card tender: the terminal reads which it is.
    .filter((x, i, all) => x.kind !== 'CARD' || all.findIndex((y) => y.kind === 'CARD') === i)
  /** On account is someone's. */
  const isClosed = (x: TenderType): boolean =>
    state.busy || (x.kind === 'ON_ACCOUNT' && !state.cart?.customerId)
  const active = Math.min(cursor, offered.length - 1)
  const cash = offered.find((x) => x.kind === 'CASH')
  /** The last try, when the terminal took nothing: said until something else is tried. */
  const last = checkout.payments.reduce<Payment | undefined>(
    (a, p) => (a && a.id > p.id ? a : p),
    undefined
  )
  const failed = last?.status === 'DECLINED' || last?.status === 'TIMED_OUT' ? last : undefined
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
      {!settled && state.cart?.postVoidOfId != null && (
        <p className={classes.notice}>{t('postVoidRefund')}</p>
      )}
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
      {failed && (
        <p className={classes.refused} role="alert">
          {t(failed.status === 'DECLINED' ? 'cardDeclined' : 'cardNoAnswer', {
            amount: money(unsigned(failed.amount))
          })}
          {failed.terminalMessage && ` ${failed.terminalMessage}`}
        </p>
      )}
      {tenders.error && <Unreadable error={tenders.error} />}
      {!settled && (
        <>
          <BarInput
            label={t('chooseTender')}
            value=""
            placeholder={t('arrowsEnter')}
            onChange={() => say(t('tenderFirst'))}
            onEnter={() => {
              const at = offered[active]
              if (at && !isClosed(at)) setAsking(at)
            }}
            onMove={(by) => setCursor(Math.max(0, Math.min(active + by, offered.length - 1)))}
          />
          {cash && !refund && (
            <div className={classes.tiles4}>
              {nextNotes(toCents(cashDue)).map((n) => (
                <Tile
                  key={n}
                  label={money(fromCents(n))}
                  value={cash.name}
                  disabled={state.busy}
                  onClick={() => take(cash, fromCents(n))}
                />
              ))}
            </div>
          )}
          <div className={classes.tiles3}>
            {offered.map((x, i) => (
              <Tile
                key={x.id}
                label={nameOf(x)}
                active={i === active}
                disabled={isClosed(x)}
                onClick={() => {
                  setCursor(i)
                  setAsking(x)
                }}
              />
            ))}
          </div>
          <TestMode />
          {asking && (
            <NumberPad
              title={nameOf(asking)}
              detail={`${t(refund ? 'toGiveBack' : 'leftToPay')} ${money(dueIn(asking.kind))}`}
              kind="amount"
              // Under 3 cents left, cash settles it with nothing.
              positive={toCents(dueIn(asking.kind)) !== 0}
              value={dueIn(asking.kind)}
              action={t(fieldsOf(asking.kind) ? 'nextOne' : refund ? 'refund' : 'pay')}
              onDone={(amount) => answer(asking, amount)}
              onClose={() => setAsking(null)}
            />
          )}
        </>
      )}
    </PaneFrame>
  )
}

/** Nobody is charged: a till must not look like it does. */
function TestMode(): React.JSX.Element | null {
  const { t } = useFrame()
  return useCardTerminal() === 'MOCK' ? <p className={classes.notice}>{t('cardTestMode')}</p> : null
}

/** A card on the terminal: the server is asked until it says what became of it. */
function TerminalPane({ payment }: { payment: Payment }): React.JSX.Element {
  const { state, store, report } = useTill()
  const { t, money } = useFrame()
  const { id } = payment
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let gone = false
    const ask = (): void => {
      timer = setTimeout(() => {
        void store
          .readPayment(id)
          .catch(report)
          .finally(() => !gone && ask())
      }, ASK_MS)
    }
    ask()
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [store, report, id])
  return (
    <PaneFrame
      first
      title={t('card')}
      footer={
        <Big
          disabled={state.busy}
          onClick={() => store.post(`payments/${id}/cancel`).catch(report)}
        >
          {t('cancelOnTerminal')}
        </Big>
      }
    >
      <BarInput
        label={t('onTerminal')}
        value=""
        onChange={() => undefined}
        onEnter={() => undefined}
      />
      <div className={classes.due} data-pos-terminal>
        <span>{t(toCents(payment.amount) < 0 ? 'toGiveBack' : 'onTerminal')}</span>
        <b>{money(unsigned(payment.amount))}</b>
      </div>
      <p className={classes.notice} role="status">
        {t('waitingForTerminal')}
      </p>
      <TestMode />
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
        {p.tenderType.kind === 'CARD' ? t('card') : p.tenderType.name}{' '}
        <span className={classes.dim}>{detail.join(' - ')}</span>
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
            {t('add')}
          </Big>
        </div>
      }
    >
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
  const onAccount = cart.accountPayment != null
  const title = t(givenBack ? 'refundComplete' : onAccount ? 'paymentComplete' : 'saleComplete')
  const next = (): void => {
    print.clear()
    home()
  }
  return (
    <section className={classes.pane} aria-label={title} data-pos-done>
      <div className={classes.paneBody}>
        <BarInput
          label={t('nextCustomer')}
          value=""
          placeholder={t('enterToGoOn')}
          onChange={() => undefined}
          onEnter={next}
        />
        <h2 className={classes.doneTitle}>{title}</h2>
        <div className={classes.due}>
          <span>{t(givenBack ? 'givenBack' : 'change')}</span>
          <b>{money(givenBack ? unsigned(checkout.paid) : checkout.change)}</b>
        </div>
        {cart.accountBalance != null && (
          <Figure name={t('accountBalance')} value={money(cart.accountBalance)} />
        )}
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
          {!onAccount && (
            <Tile
              label={t('giftReceipt')}
              disabled={printing}
              onClick={() => print.copy(cart.id, no, true)}
            />
          )}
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
