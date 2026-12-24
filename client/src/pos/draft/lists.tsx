import { useState, type ReactNode } from 'react'
import {
  CATEGORIES,
  emptyCart,
  FOUND,
  isOrder,
  lineTotal,
  matches,
  nextId,
  parseEntry,
  productOf,
  PRODUCTS,
  siteOf,
  SITES,
  totalsOf,
  type Batch,
  type Bi,
  type Cart,
  type Category,
  type Customer,
  type Found,
  type Line,
  type Product,
  type Site
} from './model'
import { newEntry } from './customers'
import { isLate } from './approvals'
import { BarInput, Big, Choice, Tile } from './parts'
import { Sheet, type SheetRow } from './Sheet'
import { useTill, type ListPane } from './till'
import classes from '../Till.module.css'

/** A row of a list; its key comes from the row itself. */
type Row = Omit<SheetRow, 'key' | 'pressed' | 'off'>

/**
 * Any list, in the cart's place: the input bar filters it, the arrows move in it,
 * Enter does what the green button does, and the right side holds the actions of the
 * row chosen. The rest of the screen (customer, totals) does not move.
 */
function ListView<T>({
  title,
  columns,
  ask,
  text,
  onText,
  rows,
  keyOf,
  start,
  draw,
  onEnter,
  marked,
  onTap,
  children,
  footer
}: {
  title: string
  /** Over the two columns at the right end. */
  columns: [string, string]
  ask: string
  text: string
  onText: (text: string) => void
  rows: T[]
  keyOf: (row: T) => string
  /** The row chosen at first; else the first one. */
  start?: string
  draw: (row: T) => Row
  onEnter: (row: T | undefined) => void
  /** Several may be chosen (a return): the ones that are. */
  marked?: (row: T) => boolean
  onTap?: (row: T) => void
  /** The right side, for the row chosen. */
  children: (row: T | undefined) => ReactNode
  footer: (row: T | undefined) => ReactNode
}): React.JSX.Element {
  const [at, setAt] = useState(start)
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
        heading={`${title} (${rows.length})`}
        columns={columns}
        at={current && keyOf(current)}
        rows={rows.map((r) => {
          const row = draw(r)
          const key = keyOf(r)
          return marked
            ? { ...row, key, lead: marked(r) ? 'X' : '', pressed: marked(r) }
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

const elsewhere = (p: Product): number =>
  SITES.reduce((sum, s) => sum + (s.here ? 0 : (p.stock[s.id] ?? 0)), 0)

/** Browsing: by category, or by what is typed. */
export function ProductList({
  pane
}: {
  pane: Extract<ListPane, { name: 'products' }>
}): React.JSX.Element {
  const { cart, add, open, home, resolve, say, l, tr, money, date } = useTill()
  const [text, setText] = useState(pane.text ?? '')
  const [category, setCategory] = useState<Category | undefined>(pane.category)
  const { qty, code } = parseEntry(text)
  const rows = PRODUCTS.filter(
    (p) => (!category || p.category === category) && matches(code, p.no, p.barcode, ...p.name)
  )
  const inCart = (p: Product): number =>
    cart.lines.reduce((sum, x) => sum + (x.no === p.no && !x.returnOf ? x.qty : 0), 0)

  /** Typed over the cart: back to it. Browsing: the list stays for the next one. */
  function take(p: Product): void {
    if (!add(p, qty)) return
    if (pane.typed) return home()
    setText('')
    say([`${qty} x ${p.name[0]} added.`, `${qty} x ${p.name[1]} ajouté.`])
  }
  function enter(p: Product | undefined): void {
    // A code scanned here is taken as it would be over the cart.
    const exact = PRODUCTS.find((x) => x.barcode === code || x.no === code.toUpperCase())
    if (exact) return take(exact)
    if (p) return take(p)
    if (!resolve(code, qty)) say([`Nothing found for "${code}".`, `Rien trouvé pour « ${code} ».`])
  }
  return (
    <ListView
      title={l('Products', 'Produits')}
      columns={[l('Here', 'Ici'), l('Price', 'Prix')]}
      ask={l('Search products', 'Chercher un produit')}
      text={text}
      onText={(v) => (pane.typed && !v ? home() : setText(v))}
      rows={rows}
      keyOf={(p) => p.no}
      start={pane.at}
      draw={(p) => ({
        lead: <Picture product={p} />,
        title: tr(p.name),
        detail: (
          <>
            <span>{p.no}</span>
            <span>
              {elsewhere(p)} {l('elsewhere', 'ailleurs')}
            </span>
            {inCart(p) > 0 && (
              <span className={classes.tag} data-strong>
                {inCart(p)} {l('in the cart', 'au panier')}
              </span>
            )}
          </>
        ),
        mid: p.stock.MTL,
        warn: !p.stock.MTL,
        end: money(p.price)
      })}
      onEnter={enter}
      footer={(p) => (
        <Big primary disabled={!p} onClick={() => p && take(p)}>
          {qty > 1
            ? l(`Add ${qty} to the cart`, `Ajouter ${qty} au panier`)
            : l('Add to the cart', 'Ajouter au panier')}
        </Big>
      )}
    >
      {(p) => (
        <>
          <div className={classes.tiles3}>
            <Tile
              label={l('All', 'Tous')}
              active={!category}
              onClick={() => setCategory(undefined)}
            />
            {CATEGORIES.map((c) => (
              <Tile
                key={c.key}
                label={tr(c.name)}
                active={category === c.key}
                onClick={() => setCategory(c.key)}
              />
            ))}
          </div>
          {p && (
            <>
              <h3 className={classes.heading}>{tr(p.name)}</h3>
              <div className={classes.photo}>{l('Picture to come', 'Photo à venir')}</div>
              <div className={classes.tiles2}>
                <Tile
                  label={l('Inventory', 'Inventaire')}
                  value={`${p.stock.MTL} ${l('here', 'ici')}, ${elsewhere(p)} ${l('elsewhere', 'ailleurs')}`}
                  onClick={() => open({ name: 'stock', no: p.no }, { text, category, at: p.no })}
                />
                <Tile
                  label={l('Next batches', 'Prochains arrivages')}
                  value={
                    p.batches[0] ? date(p.batches[0].date) : l('Nothing planned', 'Rien de prévu')
                  }
                  disabled={p.batches.length === 0}
                  onClick={() => open({ name: 'batches', no: p.no }, { text, category, at: p.no })}
                />
              </div>
            </>
          )}
        </>
      )}
    </ListView>
  )
}

/** Where the picture will be. */
function Picture({ product }: { product: Product }): React.JSX.Element {
  const { tr } = useTill()
  return <span className={classes.picture}>{tr(product.name)[0]}</span>
}

/** A cart line's source, or a product looked up: one table by site for both. */
export function StockList({ no, line }: { no: string; line?: Line }): React.JSX.Element {
  const { cart, add, setSource, open, back, home, l, tr } = useTill()
  const [text, setText] = useState('')
  const product = productOf(no)
  const need = line?.qty ?? 1
  const rows = SITES.filter((s) => (!line?.returnOf || s.here) && matches(text, s.name))
  const makesOrder = (s: Site): boolean => !s.here && cart.mode === 'now' && !line?.returnOf
  function take(s: Site | undefined): void {
    if (!s) return
    if (line) {
      setSource(line.id, s.id)
      back()
    } else if (add(product, 1, { source: s.id })) home()
  }
  return (
    <ListView
      title={`${line?.returnOf ? l('Return to', 'Retourner à') : l('Inventory', 'Inventaire')} - ${tr(product.name)}`}
      columns={[l('Delay', 'Délai'), l('In stock', 'En stock')]}
      ask={l('Site', 'Site')}
      text={text}
      onText={setText}
      rows={rows}
      keyOf={(s) => s.id}
      start={line?.source}
      draw={(s) => ({
        title: s.name,
        detail: (
          <>
            {line?.source === s.id && (
              <span className={classes.tag} data-strong>
                {l('Current source', 'Provenance actuelle')}
              </span>
            )}
            {!line?.returnOf && (product.stock[s.id] ?? 0) < need && (
              <span className={classes.tag} data-warn>
                {l('Not enough', 'Insuffisant')}
              </span>
            )}
          </>
        ),
        mid: s.here ? l('Today', "Aujourd'hui") : l(`${s.days} days`, `${s.days} jours`),
        end: product.stock[s.id] ?? 0
      })}
      onEnter={take}
      footer={(s) => (
        <Big primary disabled={!s} onClick={() => take(s)}>
          {line?.returnOf
            ? l('Return it here', 'Retourner ici')
            : line
              ? l('Take it from here', "Prendre d'ici")
              : l('Add from here', "Ajouter d'ici")}
        </Big>
      )}
    >
      {(s) => (
        <>
          {s && makesOrder(s) && (
            <p className={classes.notice}>
              {l(
                'From another site: the cart becomes a pickup order.',
                "D'un autre site : le panier devient une commande à ramasser."
              )}
            </p>
          )}
          {!line?.returnOf && (
            <Tile
              label={l('Next batches', 'Prochains arrivages')}
              value={String(product.batches.length)}
              disabled={product.batches.length === 0}
              onClick={() => open({ name: 'batches', no, line: line?.id })}
            />
          )}
        </>
      )}
    </ListView>
  )
}

/** What arrives next, and how much of it nobody was promised. */
export function BatchList({ no, line }: { no: string; line?: Line }): React.JSX.Element {
  const { cart, add, setSource, home, l, tr, date } = useTill()
  const [text, setText] = useState('')
  const product = productOf(no)
  const need = line?.qty ?? 1
  const free = (b: Batch): number => b.qty - b.reserved
  const rows = product.batches.filter((b) => matches(text, b.no, siteOf(b.site).name, b.date))
  function take(b: Batch | undefined): void {
    if (!b || free(b) < need) return
    if (line) setSource(line.id, b.site, b.date)
    else if (!add(product, 1, { source: b.site, arrives: b.date })) return
    home()
  }
  return (
    <ListView
      title={`${l('Next batches', 'Prochains arrivages')} - ${tr(product.name)}`}
      columns={[l('Quantity', 'Quantité'), l('Free', 'Libre')]}
      ask={l('Batch or site', 'Arrivage ou site')}
      text={text}
      onText={setText}
      rows={rows}
      keyOf={(b) => b.no}
      draw={(b) => ({
        title: date(b.date),
        detail: (
          <>
            <span>{b.no}</span>
            <span>
              {l('at', 'à')} {siteOf(b.site).name}
            </span>
            <span>
              {b.reserved} {l('reserved', 'réservés')}
            </span>
            {free(b) < need && (
              <span className={classes.tag} data-warn>
                {l('Not enough', 'Insuffisant')}
              </span>
            )}
          </>
        ),
        mid: b.qty,
        end: free(b)
      })}
      onEnter={take}
      footer={(b) => (
        <Big primary disabled={!b || free(b) < need} onClick={() => take(b)}>
          {l(`Reserve ${need} from this batch`, `Réserver ${need} de cet arrivage`)}
        </Big>
      )}
    >
      {() => (
        <p className={classes.notice}>
          {cart.mode === 'now'
            ? l(
                'Reserving from a batch makes the cart a pickup order.',
                "Réserver d'un arrivage fait du panier une commande à ramasser."
              )
            : l('Reserved for this order.', 'Réservé pour cette commande.')}
        </p>
      )}
    </ListView>
  )
}

export function CustomerList(): React.JSX.Element {
  const { cart, customers, entry, setEntry, pickCustomer, patch, back, open, l } = useTill()
  const [text, setText] = useState('')
  const rows = customers.filter((c) =>
    matches(text, c.name, c.phone, c.phone.replace(/\D/g, ''), c.no, c.address, c.email ?? '')
  )
  const orders = (c: Customer): number =>
    FOUND.filter((f) => f.kind === 'order' && f.cart.customer?.no === c.no).length
  function choose(c: Customer | undefined): void {
    if (c) pickCustomer(c)
    else create()
  }
  /** What was searched for starts a new one; with nothing typed, the one left unfinished. */
  function create(): void {
    if (text.trim()) setEntry(newEntry(text))
    open({ name: 'newCustomer' })
  }
  return (
    <ListView
      title={l('Customers', 'Clients')}
      columns={[l('Phone', 'Téléphone'), l('Orders', 'Commandes')]}
      ask={l('Name, phone or number', 'Nom, téléphone ou numéro')}
      text={text}
      onText={setText}
      rows={rows}
      keyOf={(c) => c.no}
      start={cart.customer?.no}
      draw={(c) => ({
        title: c.name,
        detail: (
          <>
            <span>{c.no}</span>
            <span>{c.address}</span>
          </>
        ),
        mid: c.phone,
        end: orders(c) || ''
      })}
      onEnter={choose}
      footer={(c) => (
        <Big primary onClick={() => choose(c)}>
          {c ? l('Choose this customer', 'Choisir ce client') : l('New customer', 'Nouveau client')}
        </Big>
      )}
    >
      {(c) => (
        <div className={classes.tiles2}>
          <Tile
            label={l('Their orders', 'Ses commandes')}
            disabled={!c}
            onClick={() => c && open({ name: 'find', text: c.name })}
          />
          <Tile
            label={l('Their receipts', 'Ses reçus')}
            disabled={!c}
            onClick={() => c && open({ name: 'find', kind: 'receipt', text: c.name })}
          />
          <Tile
            label={l('Walk-in customer', 'Client de passage')}
            disabled={isOrder(cart)}
            onClick={() => {
              patch({ customer: undefined, address: '' })
              back()
            }}
          />
          <Tile
            label={l('New customer', 'Nouveau client')}
            value={!text.trim() && entry.name ? entry.name : undefined}
            onClick={create}
          />
        </div>
      )}
    </ListView>
  )
}

const KINDS: { key: Found['kind']; name: Bi; open: Bi }[] = [
  {
    key: 'order',
    name: ['Orders', 'Commandes'],
    open: ['Open in the cart', 'Ouvrir dans le panier']
  },
  { key: 'held', name: ['Held', 'En attente'], open: ['Resume this cart', 'Reprendre ce panier'] },
  { key: 'receipt', name: ['Receipts', 'Reçus'], open: ['Return items', 'Retourner des articles'] }
]

/** Orders, held carts and receipts. The first two load back into the cart. */
export function FindList({
  pane,
  held
}: {
  pane: Extract<ListPane, { name: 'find' }>
  held: Found[]
}): React.JSX.Element {
  const { cart, load, open, say, l, tr, money, date } = useTill()
  const [kind, setKind] = useState<Found['kind']>(pane.kind ?? 'order')
  const [text, setText] = useState(pane.text ?? '')
  const what = KINDS.find((k) => k.key === kind) ?? KINDS[0]
  const rows = [...FOUND.filter((f) => f.kind !== 'held'), ...held].filter(
    (f) =>
      f.kind === kind &&
      matches(text, f.no, f.cart.customer?.name ?? '', f.cart.customer?.phone ?? '')
  )
  function choose(f: Found | undefined): void {
    if (!f) return
    if (f.kind === 'receipt') return open({ name: 'receipt', no: f.no }, { kind, text })
    if (cart.lines.length > 0) {
      return say([
        'Finish, hold or clear the cart first.',
        "Terminez, mettez en attente ou videz le panier d'abord."
      ])
    }
    load(f.cart)
  }
  return (
    <ListView
      key={kind}
      title={tr(what.name)}
      columns={[l('Date', 'Date'), l('Total', 'Total')]}
      ask={l('Number, customer or phone', 'Numéro, client ou téléphone')}
      text={text}
      onText={setText}
      rows={rows}
      keyOf={(f) => f.no}
      draw={(f) => ({
        title: f.cart.customer?.name ?? l('Walk-in customer', 'Client de passage'),
        detail: (
          <>
            <span>{f.no}</span>
            <span className={classes.tag}>{tr(f.status)}</span>
          </>
        ),
        mid: date(f.date),
        end: money(totalsOf(f.cart).total)
      })}
      onEnter={choose}
      footer={(f) => (
        <Big primary disabled={!f} onClick={() => choose(f)}>
          {tr(what.open)}
        </Big>
      )}
    >
      {(f) => (
        <>
          <div className={classes.segments}>
            {KINDS.map((k) => (
              <Tile
                key={k.key}
                label={tr(k.name)}
                active={kind === k.key}
                onClick={() => setKind(k.key)}
              />
            ))}
          </div>
          {f && (
            <>
              <h3 className={classes.heading}>{f.no}</h3>
              <div className={classes.preview}>
                {f.cart.lines.map((x) => (
                  <div key={x.id}>
                    {x.qty} x {tr(productOf(x.no).name)}
                  </div>
                ))}
                {f.cart.note && <div className={classes.dim}>{f.cart.note}</div>}
              </div>
              {f.kind !== 'held' && (
                <Tile
                  label={l('Print', 'Imprimer')}
                  onClick={() => say(['Not drawn yet.', 'Pas encore dessiné.'])}
                />
              )}
            </>
          )}
        </>
      )}
    </ListView>
  )
}

/** A receipt's lines: Enter or a tap marks what comes back, the green button returns it. */
export function ReceiptList({ no, kept = [] }: { no: string; kept?: number[] }): React.JSX.Element {
  const { cart, patch, home, ask, l, tr, money, date } = useTill()
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<number[]>(kept)
  const sold = FOUND.find((f) => f.no === no)?.date ?? ''
  const late = isLate(no)
  const receipt: Cart = FOUND.find((f) => f.no === no)?.cart ?? emptyCart()
  const already = cart.lines.filter((x) => x.returnOf === no).map((x) => x.no)
  const rows = receipt.lines.filter((x) =>
    matches(text, x.no, productOf(x.no).barcode, ...productOf(x.no).name)
  )
  function toggle(x: Line | undefined): void {
    if (!x || already.includes(x.no)) return
    setText('')
    setPicked((p) => (p.includes(x.id) ? p.filter((id) => id !== x.id) : [...p, x.id]))
  }
  function giveBack(): void {
    if (!late) return bring()
    ask(
      {
        asks: [
          {
            title: [`Late return, receipt ${no}`, `Retour tardif, reçu ${no}`],
            detail: [
              `Sold ${date(sold)}, more than 30 days ago.`,
              `Vendu le ${date(sold)}, il y a plus de 30 jours.`
            ]
          }
        ],
        onApproved: (by) => bring(by.name)
      },
      { picked }
    )
  }
  function bring(returnBy?: string): void {
    const returns = receipt.lines
      .filter((x) => picked.includes(x.id))
      .map((x) => ({ ...x, id: nextId(), returnOf: no, returnBy }))
    patch({ lines: [...cart.lines, ...returns], customer: cart.customer ?? receipt.customer })
    home()
  }
  return (
    <ListView
      title={`${l('Receipt', 'Reçu')} ${no}`}
      columns={[l('Quantity', 'Quantité'), l('Paid', 'Payé')]}
      ask={l('Scan what comes back', 'Balayer ce qui revient')}
      text={text}
      onText={setText}
      rows={rows}
      keyOf={(x) => String(x.id)}
      draw={(x) => ({
        title: tr(productOf(x.no).name),
        detail: (
          <>
            <span>{x.no}</span>
            {already.includes(x.no) && (
              <span className={classes.tag}>{l('Already in the cart', 'Déjà dans le panier')}</span>
            )}
          </>
        ),
        mid: x.qty,
        end: money(lineTotal(x))
      })}
      marked={(x) => picked.includes(x.id)}
      onTap={toggle}
      onEnter={toggle}
      footer={() => (
        <Big primary disabled={picked.length === 0} onClick={giveBack}>
          {late
            ? l('Ask for approval', "Demander l'approbation")
            : l(`Return ${picked.length} line(s)`, `Retourner ${picked.length} ligne(s)`)}
        </Big>
      )}
    >
      {() => (
        <>
          {late && (
            <p className={classes.notice}>
              {l(
                `Sold ${date(sold)}: past the 30 days, a supervisor must agree.`,
                `Vendu le ${date(sold)} : après 30 jours, un responsable doit approuver.`
              )}
            </p>
          )}
          <Choice
            title={l('Everything', 'Tout')}
            active={picked.length === receipt.lines.length}
            disabled={already.length > 0}
            onClick={() => setPicked(receipt.lines.map((x) => x.id))}
          />
        </>
      )}
    </ListView>
  )
}
