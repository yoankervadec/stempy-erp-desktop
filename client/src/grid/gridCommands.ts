import type { RefObject } from 'react'
import type { Command } from '../platform/commands'
import type { useText } from '../platform/useText'
import type { GridHandle } from './DataGrid'

/** The command bar's copy and selection commands for a page's grid. */
export function gridCommands(
  t: ReturnType<typeof useText>,
  grid: RefObject<GridHandle | null>,
  selectedCount: number,
  rowCount: number
): Command[] {
  return [
    {
      id: 'copyRows',
      label: selectedCount > 0 ? t('copySelectedRows', { count: selectedCount }) : t('copyRow'),
      disabled: rowCount === 0,
      run: () => void grid.current?.copyRows()
    },
    {
      id: 'copyCell',
      label: t('copyCell'),
      disabled: rowCount === 0,
      run: () => void grid.current?.copyCell()
    },
    {
      id: 'selectAll',
      label: t('selectAllRows'),
      disabled: rowCount === 0,
      run: () => grid.current?.selectAll()
    }
  ]
}
