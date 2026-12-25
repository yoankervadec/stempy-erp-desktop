import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Asked } from './askFields'
import { useFrame } from './frameContext'
import classes from './Till.module.css'

/** A big square button: a label, a line under it (its current value), a key. */
export function Tile({
  label,
  value,
  hotkey,
  onClick,
  active,
  danger,
  disabled
}: {
  label: string
  value?: string
  hotkey?: string
  onClick: () => void
  active?: boolean
  danger?: boolean
  disabled?: boolean
}): React.JSX.Element {
  return (
    <button
      type="button"
      className={classes.tile}
      data-active={active || undefined}
      data-danger={danger || undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <span className={classes.tileLabel}>{label}</span>
      {value && <span className={classes.tileValue}>{value}</span>}
      {hotkey && <span className={classes.key}>{hotkey}</span>}
    </button>
  )
}

/** One choice of a list: two lines on the left, something at the right end. */
export function Choice({
  title,
  detail,
  end,
  active,
  disabled,
  onClick
}: {
  title: ReactNode
  detail?: ReactNode
  end?: ReactNode
  active?: boolean
  disabled?: boolean
  onClick: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      className={classes.choice}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      <span className={classes.choiceText}>
        <span className={classes.choiceTitle}>{title}</span>
        {detail && <span className={classes.dim}>{detail}</span>}
      </span>
      {end && <span className={classes.choiceEnd}>{end}</span>}
    </button>
  )
}

export function Big({
  children,
  onClick,
  primary,
  danger,
  disabled
}: {
  children: ReactNode
  onClick: () => void
  primary?: boolean
  danger?: boolean
  disabled?: boolean
}): React.JSX.Element {
  return (
    <button
      type="button"
      className={classes.big}
      data-primary={primary || undefined}
      data-danger={danger || undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/** The frame of a pane: Back, its title, a body that scrolls, its main button at the bottom. */
export function PaneFrame({
  title,
  children,
  footer,
  first
}: {
  title: string
  children: ReactNode
  footer?: ReactNode
  /** Nothing under it to go back to. */
  first?: boolean
}): React.JSX.Element {
  const { back, t } = useFrame()
  return (
    <section className={classes.pane} aria-label={title}>
      <header className={classes.paneHeader}>
        {!first && (
          <button type="button" className={classes.back} onClick={back}>
            {t('back')}
          </button>
        )}
        <h2 className={classes.paneTitle} data-first={first || undefined}>
          {title}
        </h2>
      </header>
      <div className={classes.paneBody}>{children}</div>
      {footer && <footer className={classes.paneFooter}>{footer}</footer>}
    </section>
  )
}

/** What `typed` becomes once a key is pressed; `fresh`: the first key replaces the value. */
function press(typed: string, key: string, fresh: boolean): string {
  if (key === '<') return fresh ? '' : typed.slice(0, -1)
  const base = fresh ? '' : typed
  if (key === '.') return base.includes('.') ? base : `${base || '0'}.`
  return base === '0' ? key : base + key
}

/**
 * The input bar, asking for something else than a scan: an amount, a note, a
 * search. Drawn in the bar at the top whatever pane it belongs to, so there is
 * one place to type, always the same, and it always has the focus.
 */
export function BarInput({
  label,
  value,
  onChange,
  onEnter,
  onMove,
  onClear,
  placeholder,
  select,
  secret
}: {
  label: string
  value: string
  onChange: (value: string) => void
  onEnter: (shift: boolean) => void
  /** Up and down: through the table under it. */
  onMove?: (step: 1 | -1) => void
  /** Escape with something typed; absent, Escape goes back at once. */
  onClear?: () => void
  placeholder?: string
  /** The value is replaced by the first key. */
  select?: boolean
  /** A PIN: shown as dots. */
  secret?: boolean
}): React.JSX.Element | null {
  const { barSlot } = useFrame()
  if (!barSlot) return null
  return createPortal(
    <label className={classes.bar}>
      <span className={classes.barLabel}>{label}</span>
      <input
        autoFocus
        type={secret ? 'password' : 'text'}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onFocus={(e) => {
          if (select) e.currentTarget.select()
          else e.currentTarget.setSelectionRange(value.length, value.length)
        }}
        onChange={(e) => onChange(e.currentTarget.value)}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
          if (e.key === 'Enter') {
            e.preventDefault()
            // Held down from the pad, it would answer the next question too.
            if (!e.repeat) onEnter(e.shiftKey)
          } else if (step !== 0 && onMove) {
            e.preventDefault()
            onMove(step)
          } else if (e.key === 'Escape' && onClear && value) {
            e.preventDefault()
            onClear()
          }
        }}
      />
    </label>,
    barSlot
  )
}

/** Texts asked in the bar one after the other: Enter goes to the next, then on. */
export function AskFields({
  asked,
  onDone
}: {
  asked: Asked
  onDone: () => void
}): React.JSX.Element {
  const { t } = useFrame()
  const { fields, typed, errors, at } = asked
  const { key, label } = fields[at]
  return (
    <>
      <BarInput
        key={key}
        label={t(label)}
        value={typed[key] ?? ''}
        onChange={asked.type}
        onEnter={() => (at < fields.length - 1 ? asked.ask(at + 1) : onDone())}
      />
      {fields.map((f, i) => (
        <Choice
          key={f.key}
          title={t(f.label)}
          end={typed[f.key]}
          active={i === at}
          onClick={() => asked.ask(i)}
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
    </>
  )
}

/** The digits as big keys: a number pad's, a staff ID's and a PIN's. */
export function Keys({
  value,
  fresh,
  onChange,
  whole,
  code
}: {
  value: string
  /** The first key replaces the value. */
  fresh: boolean
  onChange: (value: string) => void
  whole?: boolean
  /** Digits as they come, zeros included: a staff ID, a PIN. */
  code?: boolean
}): React.JSX.Element {
  const { t } = useFrame()
  return (
    <div className={classes.pad}>
      <div className={classes.keys}>
        {['7', '8', '9', '4', '5', '6', '1', '2', '3', whole || code ? '' : '.', '0', '<'].map(
          (key, i) =>
            key ? (
              <button
                key={key}
                type="button"
                className={classes.numberKey}
                aria-label={key === '<' ? t('erase') : key}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  onChange(
                    code
                      ? key === '<'
                        ? value.slice(0, -1)
                        : value + key
                      : press(value.replace(',', '.'), key, fresh)
                  )
                }
              >
                {key === '<' ? t('erase') : key}
              </button>
            ) : (
              <span key={i} />
            )
        )}
      </div>
    </div>
  )
}

/** A figure under its name: a report's, a count's. */
export function Figure({ name, value }: { name: string; value: string }): React.JSX.Element {
  return (
    <div className={classes.orderRow}>
      <span>{name}</span>
      <b>{value}</b>
    </div>
  )
}

/** A small mark on a row. */
export function Tag({
  children,
  warn,
  strong
}: {
  children: ReactNode
  warn?: boolean
  strong?: boolean
}): React.JSX.Element {
  return (
    <span className={classes.tag} data-warn={warn || undefined} data-strong={strong || undefined}>
      {children}
    </span>
  )
}

/** Under a table of the till: its sums, where the cart has its totals. */
export function Foot({
  name,
  value,
  children
}: {
  name: string
  value: string
  children?: ReactNode
}): React.JSX.Element | null {
  const { footSlot } = useFrame()
  if (!footSlot) return null
  return createPortal(
    <div className={classes.totals}>
      <dl className={classes.breakdown}>{children}</dl>
      <div className={classes.total}>
        <span>{name}</span>
        <b>{value}</b>
      </div>
    </div>,
    footSlot
  )
}
