import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  cashOf,
  COUNTED_TENDERS,
  countedOf,
  DENOMINATIONS,
  isCashCounted,
  MOVES,
  NOTES,
  sessionNo,
  sumOf,
  type MoveKind,
  type Report
} from './drawer'
import { Reasons } from './linePanes'
import { fromCents, isAmount, tenderOf, toCents, type Bi } from './model'
import { BarInput, Big, Choice, Keys, PaneFrame, Tile } from './parts'
import { CASHIERS } from './permissions'
import { Sheet, type SheetRow } from './Sheet'
import { useTill, type ListPane, type MoveEntry } from './till'
import classes from '../Till.module.css'

/** Under a table of the till: its sums, where the cart has its totals. */
function Foot({
  name,
  cents,
  children
}: {
  name: string
  cents: number
  children?: ReactNode
}): React.JSX.Element | null {
  const { footSlot, money } = useTill()
  if (!footSlot) return null
  return createPortal(
    <div className={classes.totals}>
      <dl className={classes.breakdown}>{children}</dl>
      <div className={classes.total}>
        <span>{name}</span>
        <b>{money(cents)}</b>
      </div>
    </div>,
    footSlot
  )
}

function Figure({ name, value }: { name: string; value: string }): React.JSX.Element {
  return (
    <div className={classes.orderRow}>
      <span>{name}</span>
      <b>{value}</b>
    </div>
  )
}

/** The till is closed: nothing sells before it is opened. */
export function ClosedPane(): React.JSX.Element {
  const { can, open, drawer, l } = useTill()
  const mayOpen = can('pos.session.open') === 'yes'
  const last = can('pos.report.read') === 'yes' ? drawer.lastReport : null
  return (
    <section className={classes.pane} aria-label={l('Till closed', 'Caisse fermée')}>
      <div className={classes.paneBody}>
        <h2 className={classes.doneTitle}>{l('The till is closed', 'La caisse est fermée')}</h2>
        <p className={classes.notice}>
          {mayOpen
            ? l(
                'Count the cash in the drawer to open it.',
                "Comptez l'argent du tiroir pour l'ouvrir."
              )
            : l(
                'Your role does not open the till. Someone who may has to sign in.',
                "Votre rôle n'ouvre pas la caisse. Quelqu'un qui le peut doit se connecter."
              )}
        </p>
        {last && (
          <Big onClick={() => open({ name: 'report', report: last })}>
            {l('Last closing report', 'Dernier rapport de fermeture')}
          </Big>
        )}
        {!mayOpen && (
          <Big onClick={() => open({ name: 'cashier' })}>
            {l('Switch cashier', 'Changer de caissier')}
          </Big>
        )}
      </div>
      {mayOpen && (
        <footer className={classes.paneFooter}>
          <Big primary onClick={() => open({ name: 'count', to: 'open' })}>
            {l('Open the till', 'Ouvrir la caisse')} <small>F9</small>
          </Big>
        </footer>
      )}
    </section>
  )
}

/** DRAFT only: the real one asks for a staff ID and a PIN. Shows what each role changes. */
export function CashierPane(): React.JSX.Element {
  const { cashier, signIn, l, tr } = useTill()
  return (
    <PaneFrame title={l('Switch cashier', 'Changer de caissier')}>
      <p className={classes.notice}>
        {l(
          'Draft: tap a name to see the till with that role. The real till asks for a staff ID and a PIN.',
          "Ébauche : touchez un nom pour voir la caisse avec ce rôle. La vraie caisse demande un numéro d'employé et un NIP."
        )}
      </p>
      {CASHIERS.map((c) => (
        <Choice
          key={c.id}
          title={`${c.name} (${c.id})`}
          detail={tr(c.role)}
          active={c.id === cashier.id}
          onClick={() => signIn(c)}
        />
      ))}
    </PaneFrame>
  )
}

const MOVE_KINDS: MoveKind[] = ['drop', 'noSale', 'paidIn', 'paidOut']
const PERMISSION_OF = {
  drop: 'pos.cash.drop',
  noSale: 'pos.cash.noSale',
  paidIn: 'pos.cash.paidIn',
  paidOut: 'pos.cash.paidOut'
} as const

/** The drawer's day on the left; what may be done with it on the right. */
export function DrawerList({
  pane
}: {
  pane: Extract<ListPane, { name: 'drawer' }>
}): React.JSX.Element | null {
  const { drawer, cart, cashier, can, allow, open, home, say, l, tr, money } = useTill()
  const [text, setText] = useState('')
  const { session } = drawer
  if (!session) return null
  const moves = [...session.movements].reverse().map((m): SheetRow => {
    const { name, sign } = MOVES[m.kind]
    return {
      key: String(m.no),
      lead: ['-', '', '+'][sign + 1],
      title: tr(name),
      detail: [
        m.at,
        m.by,
        m.what && tr(m.what),
        m.note,
        m.approvedBy && `${l('approved by', 'approuvé par')} ${m.approvedBy}`
      ]
        .filter(Boolean)
        .join(' - '),
      end: sign === 0 ? '' : money(m.cents * sign)
    }
  })
  const rows = [
    ...moves,
    {
      key: 'float',
      lead: '+',
      title: l('Opening float', "Fonds d'ouverture"),
      detail: `${session.openedAt} - ${session.openedBy}`,
      end: money(session.float)
    }
  ].filter((r) => `${r.title} ${r.detail}`.toLowerCase().includes(text.trim().toLowerCase()))
  if (pane.move) {
    return (
      <Sheet
        title={tr(MOVES[pane.move].name)}
        heading={l('Drawer today', "Tiroir aujourd'hui")}
        columns={['', l('Amount', 'Montant')]}
        rows={rows}
        side={<MovePane kind={pane.move} tried={pane.tried} />}
      />
    )
  }
  const close = (): void => {
    if (cart.lines.length > 0) {
      return say([
        'Finish, hold or void the cart first.',
        "Terminez, mettez en attente ou annulez d'abord le panier."
      ])
    }
    open({ name: 'count', to: 'close' })
  }
  return (
    <>
      <BarInput
        label={l('Search the drawer', 'Chercher au tiroir')}
        value={text}
        onChange={setText}
        onClear={() => setText('')}
        onEnter={() => undefined}
      />
      <Sheet
        title={l('Drawer and reports', 'Tiroir et rapports')}
        heading={l('Drawer today', "Tiroir aujourd'hui")}
        columns={['', l('Amount', 'Montant')]}
        rows={rows}
        footer={
          <Big primary onClick={home}>
            {l('Back to the sale', 'Revenir à la vente')}
          </Big>
        }
      >
        <div className={classes.tiles2}>
          {MOVE_KINDS.filter((kind) => can(PERMISSION_OF[kind]) !== 'no').map((kind) => (
            <Tile
              key={kind}
              label={tr(MOVES[kind].name)}
              value={kind === 'noSale' ? l('Without a sale', 'Sans vente') : undefined}
              onClick={() => open({ name: 'drawer', move: kind })}
            />
          ))}
          <Tile
            label={l('Reprint a receipt', 'Réimprimer un reçu')}
            value={l('The last one', 'Le dernier')}
            onClick={() =>
              allow(
                'pos.receipt.reprint',
                {
                  title: ['Reprint the last receipt', 'Réimprimer le dernier reçu'],
                  detail: ['Receipt 0001-000482', 'Reçu 0001-000482']
                },
                () => say(['Receipt printed again.', 'Reçu réimprimé.'])
              )
            }
          />
          {can('pos.report.read') === 'yes' && (
            <Tile
              label={l('X report', 'Rapport X')}
              value={l('So far today', "Jusqu'ici aujourd'hui")}
              onClick={() => {
                const report = drawer.xReport(cashier.name)
                if (report) open({ name: 'report', report })
              }}
            />
          )}
          {can('pos.session.close') === 'yes' && (
            <Tile
              danger
              label={l('Close the till', 'Fermer la caisse')}
              value={l('Count, then the report', 'Compter, puis le rapport')}
              onClick={close}
            />
          )}
        </div>
      </Sheet>
    </>
  )
}

/** One movement: how much, why, and a note. */
function MovePane({ kind, tried }: { kind: MoveKind; tried?: MoveEntry }): React.JSX.Element {
  const { allow, can, record, back, l, tr, money } = useTill()
  const { name, reasons, sign } = MOVES[kind]
  const [typed, setTyped] = useState(tried?.typed ?? '')
  const [reason, setReason] = useState(tried?.reason ?? 0)
  const [note, setNote] = useState(tried?.note ?? '')
  const [asking, setAsking] = useState<'amount' | 'note'>(sign === 0 ? 'note' : 'amount')
  const cents = toCents(typed)
  const what: Bi | undefined = reasons[reason]
  const ready = sign === 0 || cents > 0
  const asks = can(PERMISSION_OF[kind]) === 'ask'
  const go = (): void => {
    if (!ready) return
    const amount = sign === 0 ? '' : ` ${money(cents)}`
    allow(
      PERMISSION_OF[kind],
      {
        title: [`${name[0]}${amount}`, `${name[1]}${amount}`],
        detail: [
          [what?.[0], note].filter(Boolean).join(' - '),
          [what?.[1], note].filter(Boolean).join(' - ')
        ]
      },
      (approvedBy) => {
        record({ kind, cents, what, note: note.trim() || undefined, approvedBy })
        back()
      },
      { tried: { typed, reason, note } }
    )
  }
  return (
    <PaneFrame
      title={tr(name)}
      footer={
        <Big primary disabled={!ready} onClick={go}>
          {asks ? l('Ask for approval', "Demander l'approbation") : tr(name)}
          {sign !== 0 && cents > 0 && ` ${money(cents)}`}
        </Big>
      }
    >
      {asking === 'amount' ? (
        <BarInput
          key="amount"
          label={l('Amount', 'Montant')}
          value={typed}
          onChange={(v) => isAmount(v) && setTyped(v)}
          onEnter={go}
        />
      ) : (
        <BarInput
          key="note"
          label={l('Note', 'Note')}
          value={note}
          onChange={setNote}
          onEnter={go}
        />
      )}
      {sign !== 0 && (
        <div className={classes.tiles2}>
          <Tile
            label={l('Amount', 'Montant')}
            value={typed ? money(cents) : '-'}
            active={asking === 'amount'}
            onClick={() => setAsking('amount')}
          />
          <Tile
            label={l('Note', 'Note')}
            value={note || '-'}
            active={asking === 'note'}
            onClick={() => setAsking('note')}
          />
        </div>
      )}
      {asking === 'amount' && <Keys value={typed} fresh={false} onChange={setTyped} />}
      {reasons.length > 0 && <Reasons choices={reasons} value={reason} onChange={setReason} />}
      <p className={classes.dim}>
        {l(
          'The drawer opens and a slip is printed.',
          "Le tiroir s'ouvre et un bordereau s'imprime."
        )}
      </p>
    </PaneFrame>
  )
}

/**
 * Counting: the notes and coins, and at the closing the total of every other way
 * to pay, one after the other with Enter. At the closing nothing says what was
 * expected: that comes with the report, once it is closed.
 */
export function CountList({ to }: { to: 'open' | 'close' }): React.JSX.Element {
  const { drawer, open, openTill, say, l, tr, money } = useTill()
  const { count, setCount, lastFloat } = drawer
  const { whole, values } = count
  const closing = to === 'close'
  const others = closing ? COUNTED_TENDERS.filter((t) => t.key !== 'cash') : []
  const keys = [...(whole ? ['cash'] : DENOMINATIONS.map(String)), ...others.map((t) => t.key)]
  const [at, setAt] = useState(keys[0])
  /** The next key replaces what the row holds. */
  const [fresh, setFresh] = useState(true)
  const index = Math.max(0, keys.indexOf(at))
  const key = keys[index]
  const pieces = /^\d+$/.test(key)
  const cash = cashOf(count)
  const difference = cash - lastFloat

  const go = (next: string | undefined): void => {
    if (!next) return
    setAt(next)
    setFresh(true)
  }
  const type = (v: string): void => {
    if (pieces ? !/^\d{0,4}$/.test(v) : !isAmount(v)) return
    setFresh(false)
    setCount({ whole, values: { ...values, [key]: v } })
  }
  const finish = (): void => {
    const missing = !isCashCounted(count) ? keys[0] : others.find((t) => !values[t.key])?.key
    if (missing) {
      go(missing)
      const name: Bi =
        missing === keys[0]
          ? ['the cash', 'le comptant']
          : tenderOf(others.find((t) => t.key === missing)?.key ?? 'cash').name
      return say([
        `Still to count: ${name[0]}. Type 0 when there is none.`,
        `Reste à compter : ${name[1]}. Tapez 0 s'il n'y en a pas.`
      ])
    }
    if (closing) open({ name: 'float' })
    else openTill()
  }
  const enter = (): void => {
    if (index < keys.length - 1) return go(keys[index + 1])
    // The last coin's Enter does not open the till by itself: the sum is read first.
    if (closing || whole) return finish()
    say(['Check the total, then F9.', 'Vérifiez le total, puis F9.'])
  }

  const coin = (d: number): string => money(d).replace(/[.,]00(?=\D*$)/, '')
  const rows = keys.map((k): SheetRow => {
    const typed = values[k]
    if (/^\d+$/.test(k)) {
      const d = Number(k)
      return {
        key: k,
        title: coin(d),
        mid: typed ? `x ${typed}` : '-',
        end: typed ? money(d * Number(typed)) : ''
      }
    }
    const tender = tenderOf(k as (typeof others)[number]['key'])
    return {
      key: k,
      title: tr(tender.name),
      detail:
        k === 'cash'
          ? l('All of it, float included', 'En tout, fonds compris')
          : k === 'cheque'
            ? l('Total of the cheques', 'Total des chèques')
            : l("The terminal's total", 'Total du terminal'),
      end: typed ? money(toCents(typed)) : '-'
    }
  })
  const label = pieces
    ? Number(key) >= Math.min(...NOTES)
      ? l(`How many ${coin(Number(key))} bills`, `Combien de billets de ${coin(Number(key))}`)
      : l(`How many ${coin(Number(key))} coins`, `Combien de pièces de ${coin(Number(key))}`)
    : `${tr(tenderOf(key as (typeof others)[number]['key']).name)} - ${l('total', 'total')}`

  return (
    <>
      <BarInput
        key={key}
        select
        label={label}
        value={values[key] ?? ''}
        onChange={type}
        onEnter={enter}
        onMove={(step) => go(keys[index + step])}
      />
      <Sheet
        low
        title={
          closing
            ? l('Close: count', 'Fermeture : compter')
            : l('Open the till', 'Ouvrir la caisse')
        }
        heading={l('In the drawer', 'Dans le tiroir')}
        columns={['', l('Amount', 'Montant')]}
        rows={rows}
        at={key}
        onTap={go}
        footer={
          <Big primary onClick={finish}>
            {closing
              ? l('Next: the float', 'Suivant : le fonds')
              : `${l('Open with', 'Ouvrir avec')} ${money(cash)}`}{' '}
            <small>F9</small>
          </Big>
        }
      >
        <p className={classes.notice}>
          {closing
            ? l(
                'Count without looking for a figure: what was expected shows once the till is closed.',
                "Comptez sans chercher un chiffre : ce qui était attendu s'affiche une fois la caisse fermée."
              )
            : l(
                `The last closing left ${money(lastFloat)}.`,
                `La dernière fermeture a laissé ${money(lastFloat)}.`
              )}
        </p>
        <Keys whole={pieces} value={values[key] ?? ''} fresh={fresh} onChange={type} />
        <Big
          onClick={() => {
            setCount({ whole: !whole, values })
            go(whole ? String(DENOMINATIONS[0]) : 'cash')
          }}
        >
          {whole
            ? l('Count bills and coins', 'Compter billets et pièces')
            : l('Type the cash total instead', 'Taper plutôt le total')}
        </Big>
      </Sheet>
      <Foot name={l('Cash counted', 'Comptant compté')} cents={cash}>
        {!closing && isCashCounted(count) && (
          <Figure
            name={l('Against the last closing', 'Contre la dernière fermeture')}
            value={difference === 0 ? l('The same', 'Pareil') : money(difference)}
          />
        )}
      </Foot>
    </>
  )
}

/** Counted: how much stays in the drawer for the next opening; the rest goes to the safe. */
export function FloatList(): React.JSX.Element | null {
  const { drawer, closeTill, say, l, tr, money } = useTill()
  const { count, session } = drawer
  const cash = cashOf(count)
  const [typed, setTyped] = useState(fromCents(Math.min(session?.float ?? 0, cash)))
  const [fresh, setFresh] = useState(true)
  if (!session) return null
  const left = toCents(typed)
  const type = (v: string): void => {
    if (!isAmount(v)) return
    setFresh(false)
    setTyped(v)
  }
  const go = (): void => {
    if (!typed || left > cash) {
      return say([
        `At most what was counted: ${money(cash)}.`,
        `Au plus ce qui a été compté : ${money(cash)}.`
      ])
    }
    closeTill(left)
  }
  return (
    <>
      <BarInput
        select
        label={l('Left in the drawer', 'Laissé dans le tiroir')}
        value={typed}
        onChange={type}
        // The closing is final: Enter alone does not do it.
        onEnter={() => say(['Check, then F9 to close.', 'Vérifiez, puis F9 pour fermer.'])}
      />
      <Sheet
        title={l('Close: the float', 'Fermeture : le fonds')}
        heading={l('Counted', 'Compté')}
        columns={['', l('Amount', 'Montant')]}
        rows={COUNTED_TENDERS.map((t) => ({
          key: t.key,
          title: tr(t.name),
          end: money(countedOf(count, t.key))
        }))}
        footer={
          <Big primary onClick={go}>
            {l('Close the till', 'Fermer la caisse')} <small>F9</small>
          </Big>
        }
      >
        <div className={classes.due}>
          <span>{l('Stays for the next opening', 'Reste pour la prochaine ouverture')}</span>
          <b>{money(left)}</b>
        </div>
        <Keys value={typed} fresh={fresh} onChange={type} />
        <p className={classes.notice}>
          {l(
            'A closed till is not opened again: the next opening starts a new session.',
            'Une caisse fermée ne se rouvre pas : la prochaine ouverture commence une nouvelle session.'
          )}
        </p>
      </Sheet>
      <Foot name={l('To the safe', 'Au coffre')} cents={Math.max(0, cash - left)}>
        <Figure name={l('Cash counted', 'Comptant compté')} value={money(cash)} />
        <Figure name={l('Left in the drawer', 'Laissé dans le tiroir')} value={money(left)} />
      </Foot>
    </>
  )
}

/** X so far, or Z once closed: expected, counted and the difference, by way to pay. */
export function ReportList({ report }: { report: Report }): React.JSX.Element {
  const { back, say, l, tr, money } = useTill()
  const { session, tenders } = report
  const closed = report.kind === 'Z'
  const off = (t: Report['tenders'][number]): number =>
    t.counted === undefined ? 0 : t.counted - t.expected
  const title = closed
    ? l('Closing report (Z)', 'Rapport de fermeture (Z)')
    : l('X report', 'Rapport X')
  return (
    <>
      <BarInput
        label={title}
        value=""
        placeholder={l('Enter to go on', 'Entrée pour continuer')}
        onChange={() => undefined}
        onEnter={back}
      />
      <Sheet
        title={title}
        heading={`${title} - ${sessionNo(session)}`}
        columns={
          closed
            ? [l('Counted', 'Compté'), l('Over / short', 'Écart')]
            : ['', l('Expected', 'Attendu')]
        }
        rows={tenders.map((t) => ({
          key: t.key,
          title: tr(tenderOf(t.key).name),
          detail: closed ? `${l('Expected', 'Attendu')} ${money(t.expected)}` : undefined,
          mid: closed && t.counted !== undefined ? money(t.counted) : '',
          end: !closed
            ? money(t.expected)
            : t.counted === undefined
              ? l('Not counted', 'Non compté')
              : off(t) === 0
                ? '-'
                : `${off(t) > 0 ? '+' : ''}${money(off(t))}`,
          off: off(t) !== 0
        }))}
        footer={
          <div className={classes.pair}>
            <Big onClick={() => say(['Not drawn yet.', 'Pas encore dessiné.'])}>
              {l('Print', 'Imprimer')}
            </Big>
            <Big primary onClick={back}>
              {l('Done', 'Terminé')}
            </Big>
          </div>
        }
      >
        <h3 className={classes.heading}>{l('Sales', 'Ventes')}</h3>
        <Figure name={l('Transactions', 'Transactions')} value={String(session.sales)} />
        <Figure name={l('Total, with taxes', 'Total, avec taxes')} value={money(session.total)} />
        <h3 className={classes.heading}>{l('Cash', 'Comptant')}</h3>
        <Figure name={l('Opening float', "Fonds d'ouverture")} value={money(session.float)} />
        <Figure name={l('From sales', 'Des ventes')} value={money(session.takings.cash ?? 0)} />
        <Figure name={tr(MOVES.paidIn.name)} value={money(sumOf(session, 'paidIn'))} />
        <Figure name={tr(MOVES.paidOut.name)} value={money(-sumOf(session, 'paidOut'))} />
        <Figure name={tr(MOVES.drop.name)} value={money(-sumOf(session, 'drop'))} />
        <Figure
          name={l('Drawer opened without a sale', 'Tiroir ouvert sans vente')}
          value={String(session.movements.filter((m) => m.kind === 'noSale').length)}
        />
        {closed && (
          <>
            <h3 className={classes.heading}>{l('Closing', 'Fermeture')}</h3>
            <Figure
              name={l('Left in the drawer', 'Laissé dans le tiroir')}
              value={money(report.left ?? 0)}
            />
            <Figure name={l('To the safe', 'Au coffre')} value={money(report.safe ?? 0)} />
          </>
        )}
        <p className={classes.dim}>
          {l('Opened', 'Ouverte')} {session.openedAt}, {session.openedBy}.{' '}
          {closed ? l('Closed', 'Fermée') : l('Printed', 'Tiré')} {report.at}, {report.by}.
        </p>
      </Sheet>
      <Foot
        name={
          closed ? l('Total over / short', 'Écart total') : l('Cash expected', 'Comptant attendu')
        }
        cents={
          closed
            ? tenders.reduce((sum, t) => sum + off(t), 0)
            : (tenders.find((t) => t.key === 'cash')?.expected ?? 0)
        }
      />
    </>
  )
}
