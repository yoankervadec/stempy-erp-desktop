import { createContext, useContext } from 'react'
import type { Id } from '../api/types'

/**
 * Every record opens in a modal, and modals stack: a customer opened from an
 * invoice opens over it, and closing it goes back to the invoice. The stack lives
 * in the app's layout, so any screen (a list, a reference in a record) can open a
 * record without owning a modal.
 */
export interface RecordStackApi {
  /**
   * Opens a record (null: a new one) over what is open. Answers the entry's key.
   * `onCreated`: a new one was created (its first save), with its id.
   */
  open(
    resourceKey: string,
    id: Id | null,
    options?: { onClose?: () => void; onCreated?: (id: Id) => void }
  ): number
  /** Closes an entry, without its onClose (the caller is going away itself). */
  remove(key: number): void
  /**
   * The page's list offers its rows' order (null: it goes away): a record of that
   * resource opened over it, first in the stack, steps to the previous or next row.
   */
  setListNav(resourceKey: string, nav: ListNav | null): void
}

/**
 * A list's rows as shown (its filters, search and sort), for stepping from one record
 * to the next without closing it (Cmd+Up / Cmd+Down).
 */
export interface ListNav {
  /** Whether a row comes before (-1) or after (1) this record's, among those loaded or still to load. */
  has(id: Id, dir: -1 | 1): boolean
  /** The id of that row, loading the next rows past the last; null when there is none. */
  step(id: Id, dir: -1 | 1): Promise<Id | null>
  /** The list's cursor goes to this record's row. */
  show(id: Id): void
}

export const RecordStackContext = createContext<RecordStackApi | null>(null)

/** The stack, or null outside the signed-in layout. */
export function useRecordStack(): RecordStackApi | null {
  return useContext(RecordStackContext)
}
