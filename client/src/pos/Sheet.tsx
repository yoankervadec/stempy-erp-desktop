import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PaneFrame } from './parts'
import { useFrame } from './frameContext'
import classes from './Till.module.css'

/** What a row of any table shows: the cart's own columns. */
export interface SheetRow {
  key: string
  lead?: ReactNode
  title: string
  detail?: ReactNode
  mid?: ReactNode
  end?: ReactNode
  warn?: boolean
  /** The end, in red. */
  off?: boolean
  pressed?: boolean
}

/** Any table, in the cart's place, and its actions on the right. */
export function Sheet({
  title,
  heading = title,
  columns,
  rows,
  at,
  onTap,
  form,
  low,
  multi,
  empty,
  footer,
  side,
  children
}: {
  title: string
  /** Over the rows, when it says more than the title. */
  heading?: string
  /** Over the two columns at the right end. */
  columns: [string, string]
  rows: SheetRow[]
  /** The row chosen. */
  at?: string
  onTap?: (key: string) => void
  /** Fields and their values: two columns only. */
  form?: boolean
  /** Lower rows: many short ones. */
  low?: boolean
  /** Several rows may be pressed: the row chosen is only where the arrows are. */
  multi?: boolean
  empty?: string
  footer?: ReactNode
  /** The whole right side, instead of a pane around the children. */
  side?: ReactNode
  children?: ReactNode
}): React.JSX.Element {
  const { rightSlot, t } = useFrame()
  const chosen = useRef<HTMLButtonElement>(null)
  // In braces: scrollIntoView answers a promise, which an effect may not return.
  useEffect(() => {
    void chosen.current?.scrollIntoView({ block: 'nearest' })
  }, [at])
  return (
    <section
      className={classes.lines}
      aria-label={title}
      data-low={low || undefined}
      data-form={form || undefined}
      data-multi={multi || undefined}
    >
      <h2 className={`${classes.group} ${classes.columns}`}>
        <span>{heading}</span>
        <span>{columns[0]}</span>
        <span>{columns[1]}</span>
      </h2>
      {rows.map((row) => (
        <button
          key={row.key}
          ref={row.key === at ? chosen : undefined}
          type="button"
          className={classes.line}
          data-selected={row.key === at || undefined}
          aria-pressed={row.pressed ?? row.key === at}
          onClick={() => onTap?.(row.key)}
        >
          <span className={classes.lead}>{row.lead}</span>
          <span className={classes.what}>
            <span className={classes.name}>{row.title}</span>
            {row.detail && <span className={classes.tags}>{row.detail}</span>}
          </span>
          <span className={classes.unit} data-warn={row.warn || undefined}>
            {row.mid}
          </span>
          <span className={classes.lineTotal} data-warn={row.off || undefined}>
            <b>{row.end}</b>
          </span>
        </button>
      ))}
      {rows.length === 0 && <p className={classes.nothing}>{empty ?? t('nothingMatches')}</p>}
      {rightSlot &&
        createPortal(
          side ?? (
            <PaneFrame title={title} footer={footer}>
              {children}
            </PaneFrame>
          ),
          rightSlot
        )}
    </section>
  )
}
