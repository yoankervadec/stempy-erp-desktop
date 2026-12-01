import { createContext, useContext, useEffect, useId } from 'react'

/** Where a modal's changes stand: all saved; being saved; not saved (waiting, refused, or a record not created yet). */
export type SaveState = 'saved' | 'saving' | 'unsaved'

/**
 * A modal's parts that save by themselves (the record, a tab like a role's
 * permissions) report their state here; the modal shows one dot for them all.
 */
export const SaveStatusContext = createContext<
  ((key: string, state: SaveState | null) => void) | null
>(null)

/** Reports this part's state to the modal around it (nothing outside one). */
export function useReportSaveState(state: SaveState): void {
  const report = useContext(SaveStatusContext)
  const key = useId()
  useEffect(() => {
    report?.(key, state)
  }, [report, key, state])
  useEffect(() => () => report?.(key, null), [report, key])
}

/** One state for several parts: the least saved wins. */
export function combineSaveStates(states: SaveState[]): SaveState {
  if (states.includes('unsaved')) return 'unsaved'
  if (states.includes('saving')) return 'saving'
  return 'saved'
}
