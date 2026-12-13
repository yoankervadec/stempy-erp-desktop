import { useCallback, useContext, useEffect } from 'react'
import type { WindowKind } from '../../../src/shared/bridge'
import { isBoolean, PreferencesContext, usePreference } from './preferences'

/** Which kind of window this renderer is in, from the main process's query string. */
export const windowKind: WindowKind = ((): WindowKind => {
  const kind = new URLSearchParams(location.search).get('window')
  return kind === 'app' || kind === 'table' ? kind : 'main'
})()

/** A list alone: its table, search and filters, nothing else. */
export const isTableWindow = windowKind === 'table'

/**
 * A table window's pin: kept above the other windows, or not. One choice for
 * every table window, kept with the user's preferences; on top until changed.
 * Applied to this window as it opens and as it changes.
 */
export function useTableWindowPin(): [boolean, (onTop: boolean) => void] {
  const [onTop, setOnTop] = usePreference('window.tableOnTop', true, isBoolean)
  const store = useContext(PreferencesContext)
  useEffect(() => {
    if (isTableWindow) window.stempy.window.setOnTop(onTop)
  }, [onTop])
  const set = useCallback(
    (next: boolean) => {
      setOnTop(next)
      // Written now: the window may close at once, and the next one reads it.
      void store?.flush()
    },
    [setOnTop, store]
  )
  return [onTop, set]
}

/** Opens a route in another window of the app. */
export function openWindow(path: string, kind: 'app' | 'table'): void {
  void window.stempy.window.open(path, kind)
}
