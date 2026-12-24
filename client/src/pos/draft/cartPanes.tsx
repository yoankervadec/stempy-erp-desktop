import { discountText, isChanged, STAFF, STORES, taxOf, TAXES, totalsOf, type Bi } from './model'
import { BarInput, Big, Choice, DateField, PaneFrame, Tile } from './parts'
import { useTill } from './till'
import classes from '../Till.module.css'

/** The actions on the cart as a whole: what the right side shows when nothing else is open. */
export function HomePane({
  onHold,
  onVoid
}: {
  onHold: () => void
  onVoid: () => void
}): React.JSX.Element {
  const { cart, open, l, tr, money } = useTill()
  const empty = cart.lines.length === 0
  return (
    <section className={classes.pane} aria-label={l('Actions', 'Actions')}>
      <div className={classes.paneBody}>
        {cart.order && <OrderCard />}
        {cart.order && <h3 className={classes.heading}>{l('Cart', 'Panier')}</h3>}
        <div className={classes.tiles3}>
          <Tile
            label={l('Discount', 'Rabais')}
            value={cart.discount && discountText(cart.discount, money)}
            active={!!cart.discount}
            hotkey="F6"
            disabled={empty}
            onClick={() => open({ name: 'discount' })}
          />
          <Tile
            label={l('Taxes', 'Taxes')}
            value={cart.tax === 'standard' ? undefined : tr(taxOf(cart.tax).name)}
            active={cart.tax !== 'standard'}
            hotkey="F7"
            onClick={() => open({ name: 'tax' })}
          />
          <Tile
            label={l('Salesperson', 'Vendeur')}
            value={cart.staff}
            onClick={() => open({ name: 'staff' })}
          />
          <Tile
            label={l('Note', 'Note')}
            value={cart.note}
            active={!!cart.note}
            onClick={() => open({ name: 'note' })}
          />
          <Tile
            label={l('Hold', 'En attente')}
            hotkey="F8"
            disabled={empty || !!cart.order}
            onClick={onHold}
          />
          <Tile
            danger
            label={cart.order ? l('Close order', 'Fermer la commande') : l('Void', 'Annuler')}
            disabled={empty && !cart.customer}
            onClick={onVoid}
          />
        </div>
        <h3 className={classes.heading}>{l('Find', 'Trouver')}</h3>
        <div className={classes.tiles3}>
          <Tile
            label={l('Products', 'Produits')}
            hotkey="F1"
            onClick={() => open({ name: 'products' })}
          />
          <Tile
            label={l('Orders, carts', 'Commandes, paniers')}
            hotkey="F3"
            onClick={() => open({ name: 'find' })}
          />
          <Tile
            label={l('Return', 'Retour')}
            onClick={() => open({ name: 'find', kind: 'receipt' })}
          />
        </div>
        <h3 className={classes.heading}>{l('Till', 'Caisse')}</h3>
        <div className={classes.tiles2}>
          <Tile
            label={l('Gift card', 'Carte-cadeau')}
            value={l('Sell, reload, balance', 'Vendre, recharger, solde')}
            onClick={() => open({ name: 'more' })}
          />
          <Tile
            label={l('Drawer and reports', 'Tiroir et rapports')}
            value={l('Drop, X report, close', 'Dépôt, rapport X, fermeture')}
            onClick={() => open({ name: 'drawer' })}
          />
        </div>
      </div>
    </section>
  )
}

/** The order loaded in the cart: where it stands and what can be done with it. */
function OrderCard(): React.JSX.Element {
  const { cart, patch, open, l, money } = useTill()
  const totals = totalsOf(cart)
  const ready = cart.lines.filter((x) => x.stage === 'ready' && !x.cancelled).length
  const changed = isChanged(cart)
  return (
    <div className={classes.orderCard}>
      <div className={classes.orderRow}>
        <span>{l('Deposit paid', 'Acompte versé')}</span>
        <b>{money(cart.order?.deposit ?? 0)}</b>
      </div>
      <div className={classes.orderRow}>
        <span>{l('Balance', 'Solde')}</span>
        <b>{money(totals.balance)}</b>
      </div>
      {cart.handingOver ? (
        <Big onClick={() => patch({ handingOver: false, payments: [] })}>
          {l('Back to the whole order', 'Revenir à la commande entière')}
        </Big>
      ) : (
        cart.mode === 'pickup' && (
          <Big
            disabled={ready === 0 || changed}
            onClick={() => {
              patch({ handingOver: true })
              open({ name: 'pay' })
            }}
          >
            {l(`Hand over ready lines (${ready})`, `Remettre les lignes prêtes (${ready})`)}
          </Big>
        )
      )}
    </div>
  )
}

/** Where and when an order is handed over. The mode itself is switched above the cart. */
export function FulfilmentPane(): React.JSX.Element {
  const { cart, patch, back, l } = useTill()
  return (
    <PaneFrame
      title={cart.mode === 'delivery' ? l('Delivery', 'Livraison') : l('Pickup', 'Ramassage')}
      footer={
        <Big primary onClick={back}>
          {l('Done', 'Terminé')}
        </Big>
      }
    >
      {cart.mode === 'delivery' ? (
        <>
          <BarInput
            label={l('Deliver to', 'Livrer à')}
            value={cart.address}
            onChange={(address) => patch({ address })}
            onEnter={back}
          />
          <p className={classes.notice}>
            {cart.address || l('Type the address at the top.', "Tapez l'adresse en haut.")}
          </p>
          {cart.customer && cart.address !== cart.customer.address && (
            <Big onClick={() => patch({ address: cart.customer?.address ?? '' })}>
              {l("The customer's address", "L'adresse du client")}
            </Big>
          )}
        </>
      ) : (
        <>
          <h3 className={classes.heading}>{l('At which store', 'À quel magasin')}</h3>
          {STORES.map((s) => (
            <Choice
              key={s.id}
              title={s.name.split(' - ')[0]}
              detail={s.here ? l('This store', 'Ce magasin') : undefined}
              active={cart.pickupStore === s.id}
              onClick={() => patch({ pickupStore: s.id })}
            />
          ))}
        </>
      )}
      <DateField
        label={l('Promised date', 'Date promise')}
        value={cart.date}
        onChange={(date) => date && patch({ date })}
      />
    </PaneFrame>
  )
}

export function TaxPane(): React.JSX.Element {
  const { cart, patch, back, l, tr } = useTill()
  return (
    <PaneFrame
      title={l('Taxes', 'Taxes')}
      footer={
        <Big primary onClick={back} disabled={taxOf(cart.tax).needsRef && !cart.taxRef.trim()}>
          {l('Done', 'Terminé')}
        </Big>
      }
    >
      {TAXES.map((tax) => (
        <Choice
          key={tax.key}
          title={tr(tax.name)}
          detail={tr(tax.hint)}
          active={cart.tax === tax.key}
          onClick={() => patch({ tax: tax.key, taxRef: '' })}
        />
      ))}
      {taxOf(cart.tax).needsRef && (
        <BarInput
          key={cart.tax}
          label={l('Card number', 'Numéro de la carte')}
          value={cart.taxRef}
          onChange={(taxRef) => patch({ taxRef })}
          onEnter={() => cart.taxRef.trim() && back()}
        />
      )}
    </PaneFrame>
  )
}

export function StaffPane(): React.JSX.Element {
  const { cart, patch, back, l } = useTill()
  return (
    <PaneFrame title={l('Salesperson', 'Vendeur')}>
      {STAFF.map((name) => (
        <Choice
          key={name}
          title={name}
          active={cart.staff === name}
          onClick={() => {
            patch({ staff: name })
            back()
          }}
        />
      ))}
    </PaneFrame>
  )
}

const GIFT: Bi[] = [
  ['Sell a gift card', 'Vendre une carte-cadeau'],
  ['Reload a gift card', 'Recharger une carte-cadeau'],
  ['Balance', 'Solde']
]

/** Not drawn yet: what gift cards will offer. */
export function GiftPane(): React.JSX.Element {
  const { say, l, tr } = useTill()
  return (
    <PaneFrame title={l('Gift card', 'Carte-cadeau')}>
      <div className={classes.tiles2}>
        {GIFT.map((name) => (
          <Tile
            key={name[0]}
            label={tr(name)}
            onClick={() => say(['Not drawn yet.', 'Pas encore dessiné.'])}
          />
        ))}
      </div>
    </PaneFrame>
  )
}
