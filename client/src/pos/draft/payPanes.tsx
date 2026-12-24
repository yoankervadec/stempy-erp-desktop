import { useState } from 'react'
import {
  fromCents,
  isAmount,
  isOrder,
  toCents,
  nextId,
  tenderOf,
  TENDERS,
  toNickel,
  totalsOf,
  type Bi,
  type Cart,
  type Tender
} from './model'
import { BarInput, Big, Choice, Keys, PaneFrame, Tile } from './parts'
import { originalTenders } from './approvals'
import { useTill, type ApprovedRefund } from './till'
import classes from '../Till.module.css'

/** The amount first (the whole balance unless typed), then how it is paid. */
export function PayPane({
  tried,
  approved,
  onComplete
}: {
  /** The amount typed when an approval was asked for and not given. */
  tried?: string
  /** Back from an approval: the refund it allowed. */
  approved?: ApprovedRefund
  onComplete: (title: Bi, change: number) => void
}): React.JSX.Element {
  const { cart, patch, say, ask, payWith, l, tr, money } = useTill()
  const totals = totalsOf(cart)
  const refund = totals.balance < 0
  const due = Math.abs(totals.balance)
  const [typed, setTyped] = useState<string | null>(
    approved ? fromCents(approved.cents) : (tried ?? null)
  )
  const [tender, setTender] = useState<Tender | null>(approved?.tender ?? null)
  const [details, setDetails] = useState<Record<string, string>>({})
  /** Which of the tender's fields the input bar asks for. */
  const [asking, setAsking] = useState(0)
  const change = cart.payments.reduce((sum, p) => sum + (p.change ?? 0), 0)
  const amount = typed === null ? due : toCents(typed)
  const order = isOrder(cart)
  // An order may leave with a deposit or nothing; what is handed over is paid in full,
  // and so is a cart where something was brought back or is taken now.
  const mayOwe =
    order && !cart.handingOver && !cart.lines.some((x) => x.returnOf || (x.now && !x.cancelled))
  const settled = totals.balance === 0

  function take(key: Tender, cents: number, note?: string): void {
    if (cents <= 0) return
    const cash = key === 'cash'
    // Cash settles the balance rounded to five cents; only cash gives change.
    const covers = cents >= (cash ? toNickel(due) : due)
    if (!cash && cents > due) {
      return say([
        'Only cash gives change: the amount is above the balance.',
        'Seul le comptant rend la monnaie : le montant dépasse le solde.'
      ])
    }
    const kept = covers ? due : cents
    patch({
      payments: [
        ...cart.payments,
        {
          id: nextId(),
          tender: key,
          amount: refund ? -kept : kept,
          details: note,
          change: cash && covers && !refund ? cents - toNickel(due) : 0
        }
      ]
    })
    setTyped(null)
    setTender(null)
    setDetails({})
    setAsking(0)
  }

  /** A refund goes back on what was paid with; on anything else, a supervisor agrees. */
  const originals = refund ? originalTenders(cart) : []
  function choose(key: Tender): void {
    const go = (): void =>
      tenderOf(key).fields.length > 0 ? setTender(key) : take(key, cashOr(key))
    if (!refund || originals.includes(key)) return go()
    const paid = originals.map((x) => tenderOf(x).name)
    const cents = cashOr(key)
    ask(
      {
        asks: [
          {
            title: [
              `Refund ${money(cents)}: ${tenderOf(key).name[0]}`,
              `Rembourser ${money(cents)} : ${tenderOf(key).name[1]}`
            ],
            detail: [
              `It was paid with ${paid.map((x) => x[0]).join(', ')}.`,
              `Payé avec : ${paid.map((x) => x[1]).join(', ')}.`
            ]
          }
        ],
        onApproved: (by) => {
          if (tenderOf(key).fields.length > 0) payWith({ tender: key, cents, by: by.name })
          else take(key, cents, `${l('approved by', 'approuvé par')} ${by.name}`)
        }
      },
      // An approval used before is not found again behind this one.
      { tried: typed ?? undefined, approved: undefined }
    )
  }

  /** Untouched, cash is the balance to the nickel. */
  function cashOr(key: Tender): number {
    return key === 'cash' && typed === null ? toNickel(due) : amount
  }

  if (tender) {
    const choice = tenderOf(tender)
    const asked = choice.fields[asking] ?? choice.fields[0]
    const add = (): void =>
      take(
        tender,
        amount,
        [
          ...choice.fields.map((f) => details[f.key]),
          approved?.tender === tender && `${l('approved by', 'approuvé par')} ${approved.by}`
        ]
          .filter(Boolean)
          .join(' - ')
      )
    return (
      <PaneFrame
        title={`${tr(choice.name)} ${money(amount)}`}
        footer={
          <div className={classes.pair}>
            <Big
              onClick={() => {
                setTender(null)
                setAsking(0)
              }}
            >
              {l('Other method', 'Autre mode')}
            </Big>
            <Big primary onClick={add}>
              {l('Approved', 'Approuvé')}
            </Big>
          </div>
        }
      >
        {choice.fields[0]?.key === 'approval' && (
          <p className={classes.notice}>
            {l(
              `Key ${money(amount)} on the terminal, then enter its answer.`,
              `Entrez ${money(amount)} sur le terminal, puis inscrivez sa réponse.`
            )}
          </p>
        )}
        <BarInput
          key={asked.key}
          label={tr(asked.name)}
          value={details[asked.key] ?? ''}
          onChange={(v) => setDetails((d) => ({ ...d, [asked.key]: v }))}
          onEnter={() => (asking < choice.fields.length - 1 ? setAsking(asking + 1) : add())}
        />
        {choice.fields.map((f, i) => (
          <Choice
            key={f.key}
            title={tr(f.name)}
            end={details[f.key]}
            active={i === asking}
            onClick={() => setAsking(i)}
          />
        ))}
      </PaneFrame>
    )
  }

  const title = cart.handingOver
    ? l('Pay and hand over', 'Payer et remettre')
    : refund
      ? l('Refund', 'Remboursement')
      : order
        ? l('Deposit or payment', 'Acompte ou paiement')
        : l('Payment', 'Paiement')
  // What a customer would hand over: the exact amount, then the next round ones.
  const notes = [
    ...new Set([toNickel(due), ...[500, 2000, 5000, 10000].map((n) => Math.ceil(due / n) * n)])
  ]
    .sort((a, b) => a - b)
    .slice(0, 4)
  const presets: { label: string; value: string; cents: number }[] = [
    { label: '20 %', value: l('Deposit', 'Acompte'), cents: Math.ceil(due * 0.2) },
    { label: '50 %', value: l('Deposit', 'Acompte'), cents: Math.ceil(due * 0.5) },
    { label: l('All', 'Tout'), value: money(due), cents: due }
  ]
  return (
    <PaneFrame
      title={title}
      footer={
        <Big
          primary
          disabled={!settled && !mayOwe}
          onClick={() => onComplete(completeTitle(cart), change)}
        >
          {settled
            ? l('Complete', 'Terminer')
            : mayOwe
              ? cart.payments.length > 0
                ? l('Save the order', 'Enregistrer la commande')
                : l('Save without a deposit', 'Enregistrer sans acompte')
              : `${refund ? l('To give back', 'À rembourser') : l('Left to pay', 'Reste à payer')} ${money(due)}`}
        </Big>
      }
    >
      {settled && (
        <BarInput
          label={l('Paid: Enter to complete', 'Payé : Entrée pour terminer')}
          value=""
          onChange={() => undefined}
          onEnter={() => onComplete(completeTitle(cart), change)}
        />
      )}
      <div className={classes.due} data-refund={refund || undefined}>
        <span>
          {settled
            ? change > 0
              ? l('Change', 'Monnaie à rendre')
              : l('Paid', 'Payé')
            : refund
              ? l('To give back', 'À rembourser')
              : l('Left to pay', 'Reste à payer')}
        </span>
        <b>{money(settled ? change : due)}</b>
      </div>
      {cart.payments.length > 0 && (
        <div className={classes.payments}>
          {cart.payments.map((p) => (
            <div key={p.id} className={classes.payment}>
              <span>
                {tr(tenderOf(p.tender).name)}
                {p.details && <span className={classes.dim}> {p.details}</span>}
              </span>
              <b>{money(p.amount)}</b>
              <button
                type="button"
                className={classes.back}
                onClick={() => patch({ payments: cart.payments.filter((x) => x.id !== p.id) })}
              >
                {l('Void', 'Annuler')}
              </button>
            </div>
          ))}
        </div>
      )}
      {!settled && (
        <>
          <BarInput
            key={due}
            select
            label={
              refund
                ? l('Amount to give back', 'Montant à rembourser')
                : l('Amount, then how it is paid', 'Montant, puis le mode')
            }
            value={typed ?? fromCents(due)}
            onChange={(v) => isAmount(v) && setTyped(v)}
            onEnter={() => say(['Now choose how it is paid.', 'Choisissez maintenant le mode.'])}
          />
          <Keys
            value={typed ?? fromCents(due)}
            fresh={typed === null}
            onChange={setTyped}
            side={
              refund
                ? undefined
                : mayOwe
                  ? presets.map((p) => (
                      <Tile
                        key={p.label}
                        label={p.label}
                        value={p.value}
                        active={typed !== null && amount === p.cents}
                        onClick={() => setTyped(fromCents(p.cents))}
                      />
                    ))
                  : notes.map((n) => (
                      <Tile
                        key={n}
                        label={money(n)}
                        value={l('Cash', 'Comptant')}
                        onClick={() => take('cash', n)}
                      />
                    ))
            }
          />
          <div className={classes.tiles3}>
            {TENDERS.map((x) => (
              <Tile
                key={x.key}
                label={tr(x.name)}
                value={originals.includes(x.key) ? l('Paid with it', 'Payé ainsi') : undefined}
                active={originals.includes(x.key)}
                disabled={x.needsCustomer && !cart.customer}
                onClick={() => choose(x.key)}
              />
            ))}
          </div>
        </>
      )}
    </PaneFrame>
  )
}

function completeTitle(cart: Cart): Bi {
  if (cart.handingOver) return ['Handed over', 'Remis au client']
  if (cart.order) return ['Order saved', 'Commande enregistrée']
  if (isOrder(cart)) return ['Order MTL000124 created', 'Commande MTL000124 créée']
  return ['Sale complete', 'Vente terminée']
}

/** After a sale: the change to hand back, the receipt, and the next customer. */
export function DonePane({
  title,
  change,
  onNext
}: {
  title: Bi
  change: number
  onNext: () => void
}): React.JSX.Element {
  const { say, l, tr, money } = useTill()
  const later = (): void => say(['Not drawn yet.', 'Pas encore dessiné.'])
  return (
    <section className={classes.pane} aria-label={tr(title)}>
      <div className={classes.paneBody}>
        <h2 className={classes.doneTitle}>{tr(title)}</h2>
        <div className={classes.due}>
          <span>{l('Change', 'Monnaie à rendre')}</span>
          <b>{money(change)}</b>
        </div>
        <h3 className={classes.heading}>{l('Receipt', 'Reçu')}</h3>
        <div className={classes.tiles2}>
          <Tile label={l('Print', 'Imprimer')} onClick={later} />
          <Tile label={l('Email', 'Courriel')} onClick={later} />
        </div>
      </div>
      <footer className={classes.paneFooter}>
        <Big primary onClick={onNext}>
          {l('Next customer', 'Client suivant')}
        </Big>
      </footer>
    </section>
  )
}
