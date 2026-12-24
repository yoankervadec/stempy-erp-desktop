import { FocusTrap } from '@mantine/core'
import { useEffect, useRef, useState } from 'react'
import { isAmount, isQuantity, scaled, step, toWire } from './cents'
import { useFrame } from './frameContext'
import { Big, Keys } from './parts'
import classes from './Till.module.css'

/** What may be typed: a quantity, an amount or a percentage, a count of notes. */
const FITS = {
  quantity: isQuantity,
  amount: isAmount,
  pieces: (typed: string): boolean => /^\d{0,4}$/.test(typed)
}

export interface NumberAsk {
  title: string
  /** Under the title: what the number is about. */
  detail?: string
  kind: keyof typeof FITS
  /** What it is now; the first key replaces it. */
  value: string
  /** The green button's words. */
  action?: string
  /** Zero is not an answer. */
  positive?: boolean
  /** Nothing is an answer: ''. */
  blank?: boolean
  /** The number as the server takes it. */
  onDone: (value: string) => void
  onClose: () => void
}

/**
 * Any number, asked over the till: tapped on its keys or typed. Give it a `key` when
 * one follows another. While it is open the till's own keys wait (Frame looks for a
 * dialog), and closed, the input bar has the focus again.
 */
export function NumberPad({
  title,
  detail,
  kind,
  value,
  action,
  positive,
  blank,
  onDone,
  onClose
}: NumberAsk): React.JSX.Element {
  const { t, focusBar } = useFrame()
  const [typed, setTyped] = useState<string | null>(null)
  /**
   * A barcode scanned by mistake is not a quantity: once something does not fit,
   * nothing more is taken and its Enter only puts the first value back.
   */
  const [stray, setStray] = useState<'held' | 'said' | null>(null)
  const shown = typed ?? value
  const wire = toWire(shown)
  const ready = shown === '' ? !!blank : wire !== null && (!positive || scaled(wire, 4) > 0)
  const input = useRef<HTMLInputElement>(null)
  // Put back, the first value is replaced by the next key, as when the pad opened.
  useEffect(() => {
    if (stray === 'said') input.current?.select()
  }, [stray])
  // Once it is gone, unless something else took the focus.
  useEffect(() => focusBar, [focusBar])

  const accept = (v: string): void => {
    setTyped(v)
    setStray(null)
  }
  const type = (v: string): void => {
    if (!FITS[kind](v)) setStray('held')
    else if (stray !== 'held' || v.length < shown.length) accept(v)
  }
  const submit = (): void => {
    if (stray === 'held') {
      setTyped(null)
      setStray('said')
    } else if (ready) onDone(shown === '' ? '' : (wire ?? ''))
  }
  const less = step(wire ?? '0', -1)
  return (
    <div className={classes.over}>
      <FocusTrap active>
        <div
          role="dialog"
          aria-modal
          aria-label={title}
          className={classes.numberPad}
          data-pos-pad
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
            else if (e.key === 'F9' && !e.repeat) submit()
            else return
            e.preventDefault()
          }}
        >
          <header>
            <h2>{title}</h2>
            {detail && <p className={classes.dim}>{detail}</p>}
          </header>
          <div className={classes.amountLine}>
            {kind === 'quantity' && (
              <Big disabled={less === null} onClick={() => less && accept(less)}>
                -
              </Big>
            )}
            <input
              ref={input}
              autoFocus
              data-autofocus
              aria-label={title}
              autoComplete="off"
              value={shown}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => type(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                // Held down, it would answer the next one too.
                if (!e.repeat) submit()
              }}
            />
            {kind === 'quantity' && (
              <Big onClick={() => accept(step(wire ?? '0', 1) ?? shown)}>+</Big>
            )}
          </div>
          {stray && (
            <p className={classes.refused} role="alert">
              {t('notANumber')}
            </p>
          )}
          <Keys
            whole={kind === 'pieces'}
            value={shown}
            fresh={typed === null}
            onChange={(v) => FITS[kind](v) && accept(v)}
          />
          <div className={classes.pair}>
            <Big onClick={onClose}>{t('cancel')}</Big>
            <Big primary disabled={!ready} onClick={submit}>
              {action ?? 'OK'}
            </Big>
          </div>
        </div>
      </FocusTrap>
    </div>
  )
}

/** A number on the right side: tapped, the pad opens. */
export function NumberButton({
  label,
  shown,
  disabled,
  onClick
}: {
  label: string
  shown: string
  disabled?: boolean
  onClick: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      className={`${classes.amount} ${classes.numberButton}`}
      disabled={disabled}
      onClick={onClick}
    >
      <span className={classes.dim}>{label}</span>
      <b>{shown}</b>
    </button>
  )
}

/** The button and its pad. */
export function NumberField({
  label,
  shown,
  onDone,
  ...ask
}: Omit<NumberAsk, 'title' | 'onClose'> & { label: string; shown: string }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <>
      <NumberButton label={label} shown={shown} onClick={() => setOpen(true)} />
      {open && (
        <NumberPad
          title={label}
          {...ask}
          onDone={(v) => {
            setOpen(false)
            onDone(v)
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}
