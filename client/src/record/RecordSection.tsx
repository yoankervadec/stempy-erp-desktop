import { SimpleGrid, UnstyledButton } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import type { MetaField } from '../api/types'
import { usePresence } from '../platform/usePresence'
import { useText } from '../platform/useText'
import classes from './RecordSection.module.css'

/** A small triangle: right while collapsed, down while open. */
function Chevron({ open }: { open: boolean }): React.JSX.Element {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
      <path d={open ? 'M1 3 L9 3 L5 8 Z' : 'M3 1 L8 5 L3 9 Z'} fill="currentColor" />
    </svg>
  )
}

/**
 * One section of a record's header fields (a FastTab): a heading that
 * collapses it, showing its promoted fields' values while collapsed, and its
 * additional fields behind "Show more". With `label` null (the record's only
 * section) there is no heading and it is always open.
 */
export function RecordSection({
  name,
  label,
  columns,
  fields,
  additional,
  promoted,
  open,
  more,
  onToggle,
  onToggleMore,
  renderField
}: {
  name: string
  label: string | null
  columns: number
  /** All of the section's fields, in its order. */
  fields: MetaField[]
  /** Those of them behind "Show more". */
  additional: MetaField[]
  /** The promoted fields with their values as shown, for the collapsed heading. */
  promoted: { field: MetaField; text: string }[]
  open: boolean
  more: boolean
  onToggle: () => void
  onToggleMore: () => void
  renderField: (f: MetaField) => ReactNode
}): React.JSX.Element {
  const t = useText()
  // In the section's order, "Show more" or not.
  const shown = more ? fields : fields.filter((f) => !additional.includes(f))
  // Its fields fold up and down when the user toggles it (not when the record opens).
  const body = usePresence(open)
  /** Clipped only while it folds: an input's focus outline stays whole otherwise. */
  const [folding, setFolding] = useState(false)
  return (
    <div data-section={name}>
      {label !== null && (
        <UnstyledButton
          className={classes.heading}
          onClick={onToggle}
          aria-expanded={open}
          title={open ? t('collapseSection') : t('expandSection')}
        >
          <Chevron open={open} />
          <span className={classes.label}>{label}</span>
          {!open && (
            <span className={classes.promoted}>
              {promoted
                .filter((p) => p.text !== '')
                .map((p) => (
                  <span key={p.field.name} title={p.field.label}>
                    {p.text}
                  </span>
                ))}
            </span>
          )}
        </UnstyledButton>
      )}
      {body.mounted && (
        <div
          className={classes.body}
          data-anim={body.anim}
          data-folding={folding || undefined}
          onAnimationStart={(e) => e.target === e.currentTarget && setFolding(true)}
          onAnimationEnd={(e) => {
            if (e.target !== e.currentTarget) return
            setFolding(false)
            body.done()
          }}
        >
          <div className={classes.bodyInner}>
            <SimpleGrid
              cols={{ base: 1, sm: Math.max(1, columns) }}
              spacing="sm"
              verticalSpacing="xs"
            >
              {shown.map(renderField)}
            </SimpleGrid>
            {additional.length > 0 && (
              <UnstyledButton className={classes.more} onClick={onToggleMore} aria-expanded={more}>
                {more ? t('showLess') : t('showMore')}
              </UnstyledButton>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
