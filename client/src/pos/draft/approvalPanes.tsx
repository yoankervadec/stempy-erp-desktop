import { useState } from 'react'
import { APPROVERS, type ApprovalRequest } from './approvals'
import { Reasons } from './linePanes'
import type { Bi } from './model'
import { BarInput, Big, Choice, Keys, PaneFrame, Tile } from './parts'
import { useTill } from './till'
import classes from '../Till.module.css'

/** As the server: five refusals lock the prompt for a while. */
const MAX_TRIES = 5

const REFUSED: Bi = [
  'Not approved. Check the staff ID and the PIN.',
  "Refusé. Vérifiez le numéro d'employé et le NIP."
]
const LOCKED: Bi = ['Too many tries. Wait 15 minutes.', 'Trop de tentatives. Attendez 15 minutes.']

/**
 * A supervisor allows one thing at the cashier's till: what is asked stays in
 * sight with the cart, the input bar takes their staff ID (or a badge's scan) then
 * their PIN. The cashier stays signed in. Going back asks for nothing, and what
 * was being typed is still there.
 */
export function ApprovalPane({ request }: { request: ApprovalRequest }): React.JSX.Element {
  const { approve, back, l, tr } = useTill()
  const [id, setId] = useState('')
  const [pin, setPin] = useState('')
  const [asking, setAsking] = useState<'id' | 'pin'>('id')
  const [tries, setTries] = useState(0)
  const [error, setError] = useState<Bi | null>(null)
  const locked = tries >= MAX_TRIES

  function next(): void {
    if (asking === 'id') {
      if (id.trim()) setAsking('pin')
      return
    }
    if (!pin || locked) return
    setPin('')
    const by = APPROVERS.find((a) => a.id === id.trim() && a.pin === pin)
    if (!by) {
      // Never says which of the two is wrong.
      setTries(tries + 1)
      setError(tries + 1 >= MAX_TRIES ? LOCKED : REFUSED)
      return
    }
    if (request.asks.some((a) => (a.percent ?? 0) > by.limit)) {
      setError([
        `${by.name} may approve up to ${by.limit} %. Ask someone else.`,
        `${by.name} peut approuver jusqu'à ${by.limit} %. Demandez à quelqu'un d'autre.`
      ])
      setId('')
      setAsking('id')
      return
    }
    approve(by, request)
  }

  const typed = asking === 'id' ? id : pin
  const type = (v: string): void => {
    setError(null)
    if (asking === 'id') setId(v)
    else setPin(v)
  }
  return (
    <PaneFrame
      title={l('Manager approval', "Approbation d'un responsable")}
      footer={
        <Big primary disabled={!typed.trim() || locked} onClick={next}>
          {asking === 'id' ? l('Next: PIN', 'Suivant : NIP') : l('Approve', 'Approuver')}
        </Big>
      }
    >
      {locked ? (
        // Still the approval's bar: nothing is scanned into the cart meanwhile.
        <BarInput
          key="locked"
          label={l('Locked', 'Verrouillé')}
          value=""
          onChange={() => undefined}
          onEnter={() => undefined}
        />
      ) : (
        <BarInput
          key={asking}
          label={asking === 'id' ? l("Approver's staff ID", "Numéro d'employé") : l('PIN', 'NIP')}
          value={typed}
          secret={asking === 'pin'}
          onChange={type}
          onEnter={next}
        />
      )}
      {request.asks.map((a) => (
        <div key={a.title[0]} className={classes.ask}>
          <b>{tr(a.title)}</b>
          <span>{tr(a.detail)}</span>
        </div>
      ))}
      {error && (
        <p className={classes.refused} role="alert">
          {tr(error)}
        </p>
      )}
      <div className={classes.tiles2}>
        <Tile
          label={l('Staff ID', "Numéro d'employé")}
          value={id || l('Type it or scan a badge', 'À taper, ou badge')}
          active={asking === 'id'}
          disabled={locked}
          onClick={() => setAsking('id')}
        />
        <Tile
          label={l('PIN', 'NIP')}
          value={'*'.repeat(pin.length) || '-'}
          active={asking === 'pin'}
          disabled={!id.trim() || locked}
          onClick={() => setAsking('pin')}
        />
      </div>
      {!locked && <Keys code value={typed} fresh={false} onChange={type} />}
      {request.within && (
        <Choice
          title={tr(request.within.label)}
          detail={l('No approval needed', 'Sans approbation')}
          onClick={() => {
            back()
            request.within?.run()
          }}
        />
      )}
      <p className={classes.dim}>
        {l('Draft:', 'Ébauche :')}{' '}
        {APPROVERS.map((a) => `${a.id} / ${a.pin} (${a.limit} %)`).join(', ')}
      </p>
    </PaneFrame>
  )
}

const VOID_REASONS: Bi[] = [
  ['Customer left', 'Client parti'],
  ['Keyed by mistake', 'Erreur de saisie'],
  ['Payment failed', 'Paiement refusé'],
  ['Test', 'Essai']
]

/** Giving up a cart with lines: a reason, and an approval if the cashier needs one. */
export function VoidPane({ onVoid }: { onVoid: () => void }): React.JSX.Element {
  const { allow, can, cart, l } = useTill()
  const [reason, setReason] = useState(0)
  const lines = cart.lines.length
  return (
    <PaneFrame
      title={l('Void the cart', 'Annuler le panier')}
      footer={
        <Big
          primary
          onClick={() =>
            allow(
              'pos.transaction.void',
              {
                title: [
                  `Void a cart of ${lines} line(s)`,
                  `Annuler un panier de ${lines} ligne(s)`
                ],
                detail: [`Reason: ${VOID_REASONS[reason][0]}`, `Motif : ${VOID_REASONS[reason][1]}`]
              },
              () => onVoid()
            )
          }
        >
          {can('pos.transaction.void') === 'ask'
            ? l('Ask for approval', "Demander l'approbation")
            : l('Void the cart', 'Annuler le panier')}
        </Big>
      }
    >
      <p className={classes.notice}>
        {l(
          'To serve someone else first, use Hold: the cart is kept as it is.',
          "Pour servir quelqu'un d'autre d'abord, utilisez En attente : le panier reste tel quel."
        )}
      </p>
      <Reasons choices={VOID_REASONS} value={reason} onChange={setReason} />
    </PaneFrame>
  )
}
