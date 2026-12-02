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
}

export const RecordStackContext = createContext<RecordStackApi | null>(null)

/** The stack, or null outside the signed-in layout. */
export function useRecordStack(): RecordStackApi | null {
  return useContext(RecordStackContext)
}
