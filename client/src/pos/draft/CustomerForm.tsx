import { useState } from 'react'
import {
  CHOICES,
  customerOf,
  FIELDS,
  lookalikes,
  problemsOf,
  tidy,
  type FieldKey
} from './customers'
import type { Bi } from './model'
import { BarInput, Big, Choice, Keys, Tile } from './parts'
import { Sheet } from './Sheet'
import { useTill } from './till'
import classes from '../Till.module.css'

/**
 * A new customer: the fields are the table, the input bar asks one after the
 * other with Enter. Only the name is needed, so the green button is there from the
 * start. Whoever it may already be shows on the right while it is typed.
 */
export function CustomerForm(): React.JSX.Element {
  const { cart, customers, entry, setEntry, pickCustomer, say, l, tr } = useTill()
  // Starts on what the search did not give.
  const [at, setAt] = useState<FieldKey>(entry.name ? 'phone' : 'name')
  const [problems, setProblems] = useState<Partial<Record<FieldKey, Bi>>>({})
  const index = FIELDS.findIndex((f) => f.key === at)
  const field = FIELDS[index]
  // A province outside Canada is typed: the list is Canada's.
  const choices = at === 'province' && entry.country !== 'CA' ? undefined : CHOICES[at]
  const found = lookalikes(entry, customers)
  const written = { ...entry, [at]: tidy(at, entry[at], entry.country) }

  const type = (value: string): void => {
    setEntry({ ...entry, [at]: value })
    if (problems[at]) setProblems({ ...problems, [at]: undefined })
  }
  const go = (next: FieldKey | undefined): void => {
    if (!next) return
    setEntry(written)
    setAt(next)
  }
  const create = (): void => {
    const refused = problemsOf(written)
    setProblems(refused)
    const first = FIELDS.find((f) => refused[f.key])
    if (first) {
      go(first.key)
      return say(refused[first.key] ?? ['', ''])
    }
    const last = Math.max(...customers.map((c) => Number(c.no.slice(2))))
    pickCustomer(customerOf(written, `CA${String(last + 1).padStart(6, '0')}`), true)
  }
  const nameOf = (key: FieldKey, value: string): string => {
    const choice = CHOICES[key]?.find((c) => c.value === value)
    return choice ? tr(choice.name) : value
  }

  return (
    <>
      <BarInput
        key={at}
        select={!!choices}
        label={tr(field.name)}
        value={choices ? nameOf(at, entry[at]) : entry[at]}
        placeholder={field.required ? undefined : l('Enter to skip', 'Entrée pour passer')}
        // A choice also answers to its first letters.
        onChange={(v) => {
          if (!choices) return type(v)
          const typed = v.trim().toLowerCase()
          const match = choices.find(
            (c) => c.value.toLowerCase() === typed || tr(c.name).toLowerCase().startsWith(typed)
          )
          if (at === 'province') type(v.toUpperCase())
          else if (typed && match) type(match.value)
        }}
        onEnter={() => (index < FIELDS.length - 1 ? go(FIELDS[index + 1].key) : create())}
        onMove={(step) => go(FIELDS[index + step]?.key)}
      />
      <Sheet
        form
        low
        title={l('New customer', 'Nouveau client')}
        columns={['', '']}
        at={at}
        onTap={(key) => go(FIELDS.find((f) => f.key === key)?.key)}
        rows={FIELDS.map((f) => {
          const problem = problems[f.key]
          const value = nameOf(f.key, entry[f.key])
          return {
            key: f.key,
            title: tr(f.name) + (f.required ? ' *' : ''),
            end: problem ? `${value} ${value && '- '}${tr(problem)}` : value || '-',
            off: !!problem
          }
        })}
        footer={
          <Big primary onClick={create}>
            {l('Create and choose', 'Créer et choisir')} <small>F9</small>
          </Big>
        }
      >
        {found.length > 0 && (
          <>
            <h3 className={classes.heading}>{l('Already a customer?', 'Déjà client ?')}</h3>
            {found.map((c) => (
              <Choice
                key={c.no}
                title={c.name}
                detail={`${c.phone} - ${c.address}`}
                onClick={() => pickCustomer(c)}
              />
            ))}
          </>
        )}
        {choices && (
          <>
            <h3 className={classes.heading}>{tr(field.name)}</h3>
            <div className={at === 'province' ? classes.tiles4 : classes.tiles2}>
              {choices.map((c) => (
                <Tile
                  key={c.value}
                  label={tr(c.name)}
                  active={entry[at] === c.value}
                  onClick={() => {
                    // Another country's province means nothing here.
                    const province =
                      at === 'country' && c.value !== entry.country
                        ? c.value === 'CA'
                          ? 'QC'
                          : ''
                        : entry.province
                    setEntry({ ...entry, province, [at]: c.value })
                    setProblems({ ...problems, [at]: undefined })
                    if (index < FIELDS.length - 1) setAt(FIELDS[index + 1].key)
                  }}
                />
              ))}
            </div>
          </>
        )}
        {at === 'phone' && <Keys code value={entry.phone} fresh={false} onChange={type} />}
        {at === 'language' && (
          <p className={classes.dim}>
            {l('For their receipts and emails.', 'Pour ses reçus et ses courriels.')}
          </p>
        )}
        {cart.mode === 'delivery' && !entry.address1 && (
          <p className={classes.notice}>
            {l(
              'This order is delivered: its address is needed before payment.',
              "Cette commande est livrée : il faudra l'adresse avant le paiement."
            )}
          </p>
        )}
      </Sheet>
    </>
  )
}
