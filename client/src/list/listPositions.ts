import type { GridPosition } from '../grid/DataGrid'
import type { ListOpening } from './listQuery'

/**
 * Where the user was in a list, per history entry: Back (or Forward) to it opens the
 * list as it was left (its filters, search and view, the cursor's row, the scroll),
 * not at the top as a new visit does. In this window's memory only: a new window or a
 * restart opens lists afresh.
 */
export interface ListPosition extends ListOpening {
  grid: GridPosition
}

/** The latest ones; older entries are rarely gone back to. */
const MAX = 50
const positions = new Map<string, ListPosition>()

export function keepListPosition(key: string, position: ListPosition): void {
  positions.delete(key)
  positions.set(key, position)
  while (positions.size > MAX) positions.delete(positions.keys().next().value!)
}

export function listPositionOf(key: string): ListPosition | undefined {
  return positions.get(key)
}
