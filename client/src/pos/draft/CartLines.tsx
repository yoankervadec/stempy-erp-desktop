import { useEffect, useRef } from 'react'
import {
  assemblyOf,
  discountText,
  isOrder,
  lineTotal,
  productOf,
  siteOf,
  taxOf,
  type Bi,
  type Line,
  type Stage
} from './model'
import { Big } from './parts'
import { useTill } from './till'
import classes from '../Till.module.css'

const STAGES: Record<Stage, Bi> = {
  ready: ['Ready', 'Prête'],
  transit: ['In transfer', 'En transfert'],
  backorder: ['Backorder', 'À recevoir'],
  fulfilled: ['Already handed over', 'Déjà remise']
}

/** The cart's lines, by how they leave when there is more than one way. */
export function CartLines({
  cursor,
  onOpen,
  held,
  ready
}: {
  cursor: number | null
  onOpen: (id: number) => void
  held: number
  ready: number
}): React.JSX.Element {
  const { cart, open, l } = useTill()
  if (cart.lines.length === 0) {
    return (
      <div className={classes.empty}>
        <p>{l('Scan a product to start.', 'Balayez un produit pour commencer.')}</p>
        <div className={classes.pair}>
          <Big onClick={() => open({ name: 'find' })}>
            {l(`Open orders (${ready})`, `Commandes ouvertes (${ready})`)}
          </Big>
          <Big onClick={() => open({ name: 'find', kind: 'held' })}>
            {l(`Held carts (${held})`, `Paniers en attente (${held})`)}
          </Big>
        </div>
      </div>
    )
  }
  const order = isOrder(cart)
  const groups = [
    {
      key: 'order',
      name: cart.mode === 'delivery' ? l('To deliver', 'À livrer') : l('To pick up', 'À ramasser'),
      lines: cart.lines.filter((x) => order && !x.now && !x.returnOf)
    },
    {
      key: 'now',
      name: l('Taken now', 'Emporté maintenant'),
      lines: cart.lines.filter((x) => (!order || x.now) && !x.returnOf)
    },
    {
      key: 'return',
      name: l('Brought back', 'Retourné'),
      lines: cart.lines.filter((x) => x.returnOf)
    }
  ].filter((g) => g.lines.length > 0)
  const plain = groups.length === 1 && groups[0].key === 'now'
  return (
    <div className={classes.lines}>
      {groups.map((g) => (
        <section key={g.key} aria-label={g.name}>
          {!plain && <h3 className={classes.group}>{g.name}</h3>}
          {g.lines.map((x) => (
            <LineRow key={x.id} line={x} selected={x.id === cursor} onOpen={() => onOpen(x.id)} />
          ))}
        </section>
      ))}
    </div>
  )
}

function LineRow({
  line,
  selected,
  onOpen
}: {
  line: Line
  selected: boolean
  onOpen: () => void
}): React.JSX.Element {
  const { cart, l, tr, money, date } = useTill()
  const row = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  const product = productOf(line.no)
  const stock = product.stock[line.source] ?? 0
  const short = !line.stage && !line.arrives && !line.returnOf && stock < line.qty
  const assembly = assemblyOf(line)
  const listed = product.price * line.qty
  const total = lineTotal(line)
  return (
    <button
      ref={row}
      type="button"
      className={classes.line}
      data-selected={selected || undefined}
      data-return={line.returnOf ? true : undefined}
      data-off={
        line.cancelled ||
        line.stage === 'fulfilled' ||
        (cart.handingOver && line.stage !== 'ready') ||
        undefined
      }
      data-cancelled={line.cancelled || undefined}
      onClick={onOpen}
    >
      <span className={classes.qty}>{line.returnOf ? -line.qty : line.qty}</span>
      <span className={classes.what}>
        <span className={classes.name}>{tr(product.name)}</span>
        <span className={classes.tags}>
          <span>{line.no}</span>
          {line.stage && <Tag strong={line.stage === 'ready'}>{tr(STAGES[line.stage])}</Tag>}
          {cart.order && !line.stage && !line.returnOf && <Tag>{l('Added', 'Ajoutée')}</Tag>}
          {line.cancelled && <Tag warn>{l('To cancel', 'À annuler')}</Tag>}
          {line.storedQty !== undefined && line.storedQty !== line.qty && (
            <Tag>{l(`Was ${line.storedQty}`, `Était ${line.storedQty}`)}</Tag>
          )}
          {line.returnOf ? (
            <Tag>
              {l('Receipt', 'Reçu')} {line.returnOf}
            </Tag>
          ) : (
            line.source !== 'MTL' && (
              <Tag>
                {l('From', 'De')} {siteOf(line.source).name}
              </Tag>
            )
          )}
          {line.arrives && (
            <Tag>
              {l('Arrives', 'Arrive le')} {date(line.arrives)}
            </Tag>
          )}
          {short && (
            <Tag warn>
              {stock > 0
                ? l(`Only ${stock} in stock`, `Seulement ${stock} en stock`)
                : l('None in stock', 'Aucun en stock')}
            </Tag>
          )}
          {line.discount && <Tag>{discountText(line.discount, money)}</Tag>}
          {line.tax && <Tag>{tr(taxOf(line.tax).name)}</Tag>}
          {(line.discountBy ?? line.priceBy ?? line.returnBy) && (
            <Tag strong>
              {l('Approved by', 'Approuvé par')} {line.discountBy ?? line.priceBy ?? line.returnBy}
            </Tag>
          )}
          {line.note && <Tag>{line.note}</Tag>}
        </span>
        {assembly > 0 && (
          <span className={classes.dim}>
            + {l('Assembly', 'Assemblage')} {money(assembly)}
          </span>
        )}
      </span>
      <span className={classes.unit}>{money(line.price)}</span>
      <span className={classes.lineTotal}>
        {!line.returnOf && !line.cancelled && total < listed && <s>{money(listed)}</s>}
        <b>{money(total)}</b>
      </span>
    </button>
  )
}

function Tag({
  children,
  warn,
  strong
}: {
  children: React.ReactNode
  warn?: boolean
  strong?: boolean
}): React.JSX.Element {
  return (
    <span className={classes.tag} data-warn={warn || undefined} data-strong={strong || undefined}>
      {children}
    </span>
  )
}
