import { useState } from 'react'
import { BarInput, Big, Choice, Keys, PaneFrame, Tile } from './parts'
import {
  discountText,
  isAmount,
  fromCents,
  toCents,
  productOf,
  siteOf,
  taxOf,
  TAXES,
  type Bi,
  type Discount,
  type Line
} from './model'
import { percentOf, shortPercent } from './approvals'
import { useTill } from './till'
import classes from '../Till.module.css'

/** The selected line: its quantity at hand, and a tile for everything else about it. */
export function LinePane({ line }: { line: Line }): React.JSX.Element {
  const { cart, patchLine, removeLine, open, back, l, tr, money, date } = useTill()
  const [fresh, setFresh] = useState(true)
  const product = productOf(line.no)
  const locked = line.stage === 'fulfilled'
  const setQty = (qty: number): void => patchLine(line.id, { qty: Math.max(1, qty) })
  if (locked) {
    return (
      <PaneFrame title={tr(product.name)}>
        <p className={classes.notice}>
          {l(
            'The customer already has this line. To take it back, use its receipt.',
            'Le client a déjà cet article. Pour le reprendre, passez par son reçu.'
          )}
        </p>
      </PaneFrame>
    )
  }
  if (line.cancelled) {
    return (
      <PaneFrame title={tr(product.name)}>
        <p className={classes.notice}>
          {l(
            'This line will be cancelled when the changes are saved.',
            "Cette ligne sera annulée à l'enregistrement des modifications."
          )}
        </p>
        <Big onClick={() => patchLine(line.id, { cancelled: false })}>
          {l('Keep the line', 'Garder la ligne')}
        </Big>
      </PaneFrame>
    )
  }
  return (
    <PaneFrame
      title={tr(product.name)}
      footer={
        <Big primary onClick={back}>
          {l('Done', 'Terminé')}
        </Big>
      }
    >
      <div className={classes.amountLine}>
        <Big onClick={() => setQty(line.qty - 1)} disabled={line.qty <= 1}>
          -
        </Big>
        <div className={classes.amount}>
          <span className={classes.dim}>{l('Quantity', 'Quantité')}</span>
          <b>{line.qty}</b>
        </div>
        <Big onClick={() => setQty(line.qty + 1)}>+</Big>
      </div>
      <Keys
        whole
        value={String(line.qty)}
        fresh={fresh}
        onChange={(v) => {
          setFresh(v === '')
          setQty(Math.min(Number(v) || 1, 9999))
        }}
      />
      <div className={classes.tiles3}>
        <Tile
          label={l('Price', 'Prix')}
          value={money(line.price)}
          disabled={!!line.returnOf}
          onClick={() => open({ name: 'price', id: line.id })}
        />
        <Tile
          label={l('Discount', 'Rabais')}
          value={line.discount ? discountText(line.discount, money) : l('None', 'Aucun')}
          disabled={!!line.returnOf}
          onClick={() => open({ name: 'lineDiscount', id: line.id })}
        />
        <Tile
          label={line.returnOf ? l('Return to', 'Retourner à') : l('Source', 'Provenance')}
          value={siteOf(line.source).name}
          onClick={() => open({ name: 'stock', no: line.no, line: line.id })}
        />
        {cart.mode !== 'now' && !line.returnOf && (
          <Tile
            label={l('Leaves', 'Départ')}
            value={line.now ? l('Taken now', 'Emporté') : l('With the order', 'Avec la commande')}
            disabled={!!line.stage}
            onClick={() =>
              patchLine(line.id, { now: !line.now, source: 'MTL', arrives: undefined })
            }
          />
        )}
        {product.assembly !== undefined && !line.returnOf && (
          <Tile
            label={l('Assembly', 'Assemblage')}
            value={
              line.assembly
                ? l('Yes', 'Oui')
                : `+ ${money(product.assembly)} / ${l('unit', 'unité')}`
            }
            active={line.assembly}
            onClick={() => patchLine(line.id, { assembly: !line.assembly })}
          />
        )}
        <Tile
          label={l('Tax', 'Taxes')}
          value={line.tax ? tr(taxOf(line.tax).name) : l('As the cart', 'Comme le panier')}
          onClick={() => open({ name: 'lineTax', id: line.id })}
        />
        <Tile
          label={l('Note', 'Note')}
          value={line.note || l('None', 'Aucune')}
          onClick={() => open({ name: 'lineNote', id: line.id })}
        />
        <Tile
          label={l('Next batches', 'Prochains arrivages')}
          value={line.arrives ? date(line.arrives) : `${product.batches.length}`}
          disabled={product.batches.length === 0 || !!line.returnOf}
          onClick={() => open({ name: 'batches', no: line.no, line: line.id })}
        />
        <Tile
          danger
          label={line.stage ? l('Cancel line', 'Annuler la ligne') : l('Remove', 'Retirer')}
          onClick={() => removeLine(line.id)}
        />
      </div>
    </PaneFrame>
  )
}

const REASONS: Bi[] = [
  ['Damaged', 'Endommagé'],
  ['Price match', 'Prix concurrent'],
  ['Floor model', 'Démonstrateur'],
  ['Goodwill', 'Geste commercial']
]

/** Why a price or a discount was given: the server asks for a reason code. */
export function Reasons({
  choices = REASONS,
  value,
  onChange
}: {
  choices?: Bi[]
  value: number
  onChange: (i: number) => void
}): React.JSX.Element {
  const { tr, l } = useTill()
  return (
    <>
      <h3 className={classes.heading}>{l('Reason', 'Motif')}</h3>
      <div className={classes.tiles2}>
        {choices.map((r, i) => (
          <Tile key={r[0]} label={tr(r)} active={i === value} onClick={() => onChange(i)} />
        ))}
      </div>
    </>
  )
}

export function PricePane({ line, tried }: { line: Line; tried?: string }): React.JSX.Element {
  const { patchLine, back, ask, cashier, l, money } = useTill()
  const { limits } = cashier
  const [typed, setTyped] = useState(tried ?? fromCents(line.price))
  const [fresh, setFresh] = useState(true)
  const [reason, setReason] = useState(0)
  const list = productOf(line.no).price
  const type = (v: string): void => {
    setFresh(false)
    setTyped(v)
  }
  const off = (price: number): number => (list > 0 ? ((list - price) / list) * 100 : 0)
  // What was approved stays approved, as long as it does not go lower.
  const limit = Math.max(limits.price, line.priceBy ? off(line.price) : 0)
  const over = off(toCents(typed)) > limit
  const apply = (): void => {
    const price = toCents(typed)
    const set = (by?: string): void => {
      patchLine(line.id, { price, priceBy: by })
      back()
    }
    if (!over) return set(off(price) > limits.price ? line.priceBy : undefined)
    const name = productOf(line.no).name
    const lowest = Math.ceil(list * (1 - limits.price / 100))
    ask(
      {
        asks: [
          {
            title: [`${name[0]}: ${money(price)}`, `${name[1]} : ${money(price)}`],
            detail: [
              `${shortPercent(off(price))} % under ${money(list)}. Your limit: ${limits.price} %.`,
              `${shortPercent(off(price))} % sous ${money(list)}. Votre limite : ${limits.price} %.`
            ],
            percent: off(price)
          }
        ],
        within: {
          label: [`Sell at ${money(lowest)}`, `Vendre à ${money(lowest)}`],
          run: () => {
            patchLine(line.id, { price: lowest, priceBy: undefined })
            back()
          }
        },
        onApproved: (by) => set(by.name)
      },
      { tried: typed }
    )
  }
  return (
    <PaneFrame
      title={l('Unit price', 'Prix unitaire')}
      footer={
        <Big primary onClick={apply} disabled={!typed}>
          {over ? l('Ask for approval', "Demander l'approbation") : l('Apply', 'Appliquer')}
        </Big>
      }
    >
      <BarInput
        select
        label={l('New unit price', 'Nouveau prix unitaire')}
        value={typed}
        onChange={(v) => isAmount(v) && type(v)}
        onEnter={apply}
      />
      <p className={classes.notice}>
        {l('List price', 'Prix courant')} {money(list)}.{' '}
        {l(`Up to ${limits.price} % off on your own.`, `Jusqu'à ${limits.price} % de moins seul.`)}
      </p>
      <Keys value={typed} fresh={fresh} onChange={type} />
      {line.price !== list && (
        <Big
          onClick={() => {
            patchLine(line.id, { price: list, priceBy: undefined })
            back()
          }}
        >
          {l('Back to the list price', 'Revenir au prix courant')}
        </Big>
      )}
      <Reasons value={reason} onChange={setReason} />
    </PaneFrame>
  )
}

/** A discount, of a line or of the whole cart. */
export function DiscountPane({
  title,
  on,
  gross,
  limit,
  value,
  approvedBy,
  tried,
  onApply
}: {
  title: string
  /** What it is taken off, for the approver. */
  on: Bi
  gross: number
  /** The most the cashier may give alone, in percent. */
  limit: number
  value?: Discount
  /** Who approved `value`. */
  approvedBy?: string
  tried?: Discount
  onApply: (d: Discount | undefined, approvedBy?: string) => void
}): React.JSX.Element {
  const { back, ask, l, money } = useTill()
  const first = tried ?? value
  const [kind, setKind] = useState<Discount['kind']>(first?.kind ?? 'percent')
  const [typed, setTyped] = useState(
    !first ? '' : first.kind === 'percent' ? String(first.value) : fromCents(first.value)
  )
  const [fresh, setFresh] = useState(true)
  const [reason, setReason] = useState(0)
  const type = (v: string): void => {
    setFresh(false)
    setTyped(v)
  }
  const read = (as: string): Discount => ({
    kind,
    value: kind === 'percent' ? Math.min(toCents(as) / 100, 100) : toCents(as)
  })
  // What was approved stays approved, as long as it does not grow.
  const allowed = Math.max(limit, approvedBy ? percentOf(value, gross) : 0)
  const over = percentOf(read(typed), gross) > allowed
  const apply = (as: string = typed): void => {
    const d = read(as)
    const percent = percentOf(d, gross)
    const set = (by?: string): void => {
      onApply(d.value > 0 ? d : undefined, by)
      back()
    }
    if (percent <= allowed) return set(percent > limit ? approvedBy : undefined)
    ask(
      {
        asks: [
          {
            title: [
              `${discountText(d, money)} on ${on[0]}`,
              `${discountText(d, money)} sur ${on[1]}`
            ],
            detail: [
              `${shortPercent(percent)} % off ${money(gross)}. Your limit: ${limit} %.`,
              `${shortPercent(percent)} % de ${money(gross)}. Votre limite : ${limit} %.`
            ],
            percent
          }
        ],
        within: {
          label: [`Give ${limit} % instead`, `Donner plutôt ${limit} %`],
          run: () => {
            onApply({ kind: 'percent', value: limit })
            back()
          }
        },
        onApproved: (by) => set(by.name)
      },
      { tried: d }
    )
  }
  return (
    <PaneFrame
      title={title}
      footer={
        <Big primary onClick={() => apply()}>
          {over ? l('Ask for approval', "Demander l'approbation") : l('Apply', 'Appliquer')}
        </Big>
      }
    >
      <div className={classes.segments}>
        <Tile
          label={l('Percent', 'Pourcentage')}
          active={kind === 'percent'}
          onClick={() => setKind('percent')}
        />
        <Tile
          label={l('Amount', 'Montant')}
          active={kind === 'amount'}
          onClick={() => setKind('amount')}
        />
      </div>
      <BarInput
        key={kind}
        select
        label={`${title} (${kind === 'percent' ? '%' : '$'})`}
        value={typed}
        onChange={(v) => isAmount(v) && type(v)}
        onEnter={() => apply()}
      />
      <p className={classes.notice}>
        {l(`Up to ${limit} % on your own.`, `Jusqu'à ${limit} % sans approbation.`)}
      </p>
      <Keys value={typed} fresh={fresh} onChange={type} />
      <div className={classes.tiles4}>
        {(kind === 'percent' ? ['5', '10', '15', '0'] : ['10', '25', '50', '0']).map((v) => (
          <Tile
            key={v}
            label={v === '0' ? l('None', 'Aucun') : kind === 'percent' ? `${v} %` : `${v} $`}
            onClick={() => apply(v)}
          />
        ))}
      </div>
      <Reasons value={reason} onChange={setReason} />
    </PaneFrame>
  )
}

export function LineTaxPane({ line }: { line: Line }): React.JSX.Element {
  const { patchLine, back, l, tr } = useTill()
  return (
    <PaneFrame title={l('Tax of this line', 'Taxes de cette ligne')}>
      <Choice
        title={l('As the cart', 'Comme le panier')}
        active={!line.tax}
        onClick={() => {
          patchLine(line.id, { tax: undefined })
          back()
        }}
      />
      {TAXES.map((tax) => (
        <Choice
          key={tax.key}
          title={tr(tax.name)}
          detail={tr(tax.hint)}
          active={line.tax === tax.key}
          onClick={() => {
            patchLine(line.id, { tax: tax.key })
            back()
          }}
        />
      ))}
    </PaneFrame>
  )
}

export function NotePane({
  title,
  value,
  onApply
}: {
  title: string
  value: string
  onApply: (note: string) => void
}): React.JSX.Element {
  const { back, l } = useTill()
  const [note, setNote] = useState(value)
  const apply = (): void => {
    onApply(note.trim())
    back()
  }
  return (
    <PaneFrame
      title={title}
      footer={
        <Big primary onClick={apply}>
          {l('Apply', 'Appliquer')}
        </Big>
      }
    >
      <BarInput label={title} value={note} onChange={setNote} onEnter={apply} />
      <p className={classes.notice}>
        {note || l('Type the note in the bar at the top.', 'Tapez la note dans la barre du haut.')}
      </p>
    </PaneFrame>
  )
}
