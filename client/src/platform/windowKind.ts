import type { WindowKind } from '../../../src/shared/bridge'

/** Which kind of window this renderer is in, from the main process's query string. */
export const windowKind: WindowKind = ((): WindowKind => {
  const kind = new URLSearchParams(location.search).get('window')
  return kind === 'app' || kind === 'table' ? kind : 'main'
})()

/** A list alone: its table, search and filters, nothing else. */
export const isTableWindow = windowKind === 'table'

/** Opens a route in another window of the app. */
export function openWindow(path: string, kind: 'app' | 'table'): void {
  void window.stempy.window.open(path, kind)
}
