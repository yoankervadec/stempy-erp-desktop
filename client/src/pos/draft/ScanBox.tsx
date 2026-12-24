import { useEffect, useRef, useState, type RefObject } from 'react'
import { parseEntry } from './model'
import { useTill } from './till'
import classes from '../Till.module.css'

/** A scanner sends its code and Enter faster than this: no list flashes under it. */
const TYPING_PAUSE = 180

/**
 * The input bar over the cart: a scan, a product, an order or a receipt number.
 * Typing words turns the cart into the product list, what was typed with it. With
 * nothing typed, the arrows move through the cart's lines and Enter opens one.
 */
export function ScanBox({
  inputRef,
  onQuantity,
  onMove,
  onOpen
}: {
  inputRef: RefObject<HTMLInputElement | null>
  /** "5*" and Enter: five of the line the cursor is on. */
  onQuantity: (qty: number) => void
  onMove: (step: 1 | -1) => void
  onOpen: () => void
}): React.JSX.Element {
  const { l, open, resolve } = useTill()
  const [text, setText] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  function search(typed: string): void {
    setText('')
    open({ name: 'products', text: typed, typed: true })
  }

  function submit(): void {
    clearTimeout(timer.current)
    const { qty, code } = parseEntry(text)
    if (code) {
      if (resolve(code, qty)) setText('')
      else search(text)
    } else if (/^\d+\*$/.test(text)) {
      onQuantity(qty)
      setText('')
    } else onOpen()
  }

  return (
    <label className={`${classes.bar} ${classes.scanBar}`}>
      <input
        ref={inputRef}
        autoFocus
        value={text}
        aria-label={l('Scan or search', 'Balayer ou chercher')}
        placeholder={l(
          'Scan or search: product, order, receipt (3* for three)',
          'Balayer ou chercher : produit, commande, reçu (3* pour trois)'
        )}
        onChange={(e) => {
          const typed = e.currentTarget.value
          setText(typed)
          clearTimeout(timer.current)
          if (parseEntry(typed).code) timer.current = setTimeout(() => search(typed), TYPING_PAUSE)
        }}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
          if (step !== 0) {
            e.preventDefault()
            onMove(step)
          } else if (e.key === 'Enter') {
            e.preventDefault()
            submit()
          } else if (e.key === 'Escape' && text) {
            // The till's own Escape (one pane back) waits for an empty bar.
            e.preventDefault()
            clearTimeout(timer.current)
            setText('')
          }
        }}
      />
    </label>
  )
}
