import { Box, Center, LoadingOverlay, Table, Text, UnstyledButton } from '@mantine/core'
import {
  flexRender,
  type Header,
  type Row as TableRow,
  type Table as TanTable
} from '@tanstack/react-table'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { isMac } from '../platform/hotkeys'
import { copyOneCell, copyTable, type CopyCell, type CopyTable } from './clipboard'
import { selectionHolds } from './selection'
import { useRowsMaxHeight } from './useRowsMaxHeight'
import classes from './DataGrid.module.css'

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> {
    align?: 'left' | 'right'
    /** The column's name when copied, if its header is not plain text. */
    label?: string
    /** A cell as copied; without it, the cell's value as text. */
    copy?: (row: TData) => CopyCell
  }
}

function SortArrow({ dir }: { dir: 'asc' | 'desc' }): React.JSX.Element {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden style={{ flex: 'none' }}>
      <path d={dir === 'asc' ? 'M5 2 L9 8 L1 8 Z' : 'M5 8 L9 2 L1 2 Z'} fill="currentColor" />
    </svg>
  )
}

/** Where a dragged column would land, and its drop mark. */
export type DropSide = 'before' | 'after'

const COLUMN_TYPE = 'application/x-stempy-column'

interface HeaderDrag {
  /** The column being dragged, if any. */
  dragging: string | null
  setDragging: (id: string | null) => void
  drop: { id: string; side: DropSide } | null
  setDrop: (drop: { id: string; side: DropSide } | null) => void
  onColumnMove: (id: string, target: string, side: DropSide) => void
}

function HeaderCell<T>({
  header,
  sortHint,
  multiSort,
  drag
}: {
  header: Header<T, unknown>
  sortHint?: string
  multiSort: boolean
  drag?: HeaderDrag
}): React.JSX.Element {
  const column = header.column
  const align = column.columnDef.meta?.align ?? 'left'
  const content = flexRender(column.columnDef.header, header.getContext())
  const sorted = column.getIsSorted()
  const sortIndex = column.getSortIndex()
  const resizable = column.getCanResize()
  const label = column.getCanSort() ? (
    <UnstyledButton
      onClick={column.getToggleSortingHandler()}
      title={sortHint}
      tabIndex={-1}
      className={classes.sortButton}
      style={{ flexDirection: align === 'right' ? 'row-reverse' : 'row' }}
    >
      <span className={classes.headerText}>{content}</span>
      {sorted && <SortArrow dir={sorted} />}
      {sorted && multiSort && (
        <Text span size="xs" c="dimmed">
          {sortIndex + 1}
        </Text>
      )}
    </UnstyledButton>
  ) : (
    <span className={classes.headerText}>{content}</span>
  )

  const dropHere = drag?.drop?.id === column.id ? drag.drop.side : undefined
  return (
    <Table.Th
      style={{
        textAlign: align,
        whiteSpace: 'nowrap'
      }}
      className={classes.th}
      data-drop={dropHere}
      aria-sort={
        !column.getCanSort()
          ? undefined
          : sorted === 'asc'
            ? 'ascending'
            : sorted === 'desc'
              ? 'descending'
              : 'none'
      }
      onDragOver={
        drag &&
        ((e) => {
          if (!drag.dragging || !e.dataTransfer.types.includes(COLUMN_TYPE)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          const box = e.currentTarget.getBoundingClientRect()
          const side: DropSide = e.clientX < box.left + box.width / 2 ? 'before' : 'after'
          if (drag.drop?.id !== column.id || drag.drop.side !== side) {
            drag.setDrop({ id: column.id, side })
          }
        })
      }
      onDrop={
        drag &&
        ((e) => {
          e.preventDefault()
          if (drag.dragging && dropHere) drag.onColumnMove(drag.dragging, column.id, dropHere)
          drag.setDragging(null)
          drag.setDrop(null)
        })
      }
    >
      {/* The label is what is dragged: the resize handle beside it must not start a drag. */}
      <div
        className={classes.headerLabel}
        style={{ justifyContent: align === 'right' ? 'flex-end' : 'flex-start' }}
        draggable={!!drag}
        onDragStart={
          drag &&
          ((e) => {
            e.dataTransfer.setData(COLUMN_TYPE, column.id)
            e.dataTransfer.effectAllowed = 'move'
            drag.setDragging(column.id)
          })
        }
        onDragEnd={
          drag &&
          (() => {
            drag.setDragging(null)
            drag.setDrop(null)
          })
        }
      >
        {label}
      </div>
      {resizable && (
        <div
          className={classes.resizer}
          data-resizing={column.getIsResizing() || undefined}
          onMouseDown={header.getResizeHandler()}
          onDoubleClick={() => column.resetSize()}
          onClick={(e) => e.stopPropagation()}
          aria-hidden
        />
      )}
    </Table.Th>
  )
}

/** What a page can ask of its grid, from its action bar or the command bar. */
export interface GridHandle {
  /** The selected rows, else the row the cursor is on, with a header row. Answers how many. */
  copyRows(): Promise<number>
  /** The cell the cursor is on. */
  copyCell(): Promise<void>
  selectAll(): void
  /** The ids of the selected rows (the table's row ids), in the order shown; [] when none. */
  selectedIds(): string[]
  /** The cursor to this row (a table row id), in view; once it is loaded, if it is not yet. */
  showRow(id: string): void
  /** Where the cursor and the scroll are: to come back to (restore). */
  position(): GridPosition
  /**
   * Back to a position: the cursor on its row once the rows are in (the first row if it
   * is gone), and the rows scrolled as they were.
   */
  restore(at: GridPosition): void
}

/** Where the user was in a grid. */
export interface GridPosition {
  /** The cursor's row (a table row id); null: no rows then. */
  rowId: string | null
  col: number
  scrollTop: number
}

/** The cell the keyboard is on. */
export interface ActiveCell<T> {
  row: TableRow<T>
  columnId: string
}

export interface DataGridProps<T> {
  table: TanTable<T>
  /** A request is running: the rows shown are the previous ones. */
  loading?: boolean
  emptyText: string
  sortHint?: string
  /**
   * Opens a row: Enter, or a click on the first column's text (drawn as a link, as in
   * Business Central). A click elsewhere only moves to the cell; a double click
   * selects the cell's text.
   */
  onRowOpen?: (row: TableRow<T>) => void
  /** With onRowOpen: whether this row opens (a report's heading may not); default all. */
  canOpenRow?: (row: TableRow<T>) => boolean
  /**
   * With onRowOpen: the link's text when the first column is empty (a draft invoice has
   * no number yet), drawn dimmed so the row still opens. None: an empty cell, no link.
   */
  openFallback?: (row: TableRow<T>) => string | undefined
  /** Told when the cell the keyboard is on changes. */
  onActiveCellChange?: (cell: ActiveCell<T> | null) => void
  /**
   * Edit mode: cells hold inputs. Up / Down and Enter move between rows (not
   * inside an open dropdown or a text area), Tab between cells, focus follows the
   * cursor; rows are not opened.
   */
  editing?: boolean
  /** How a row stands in edit mode, drawn at its start. */
  rowState?: (row: TableRow<T>) => 'dirty' | 'saving' | 'error' | undefined
  /**
   * Columns can be dragged by their header: told where one was dropped. (Widths
   * follow the table's own enableColumnResizing: fixed, with a handle per header.)
   */
  onColumnMove?: (id: string, target: string, side: DropSide) => void
  /** Rows drawn in bold (a report's headings). */
  rowEmphasis?: (row: TableRow<T>) => boolean
  /** Copy and selection, for the page's commands. */
  handle?: Ref<GridHandle>
  /** Told how many rows are selected. */
  onSelectionChange?: (count: number) => void
  /** At most this many rows in view, then the grid scrolls in its own box (in a modal). */
  maxRows?: number
  /**
   * Fills the height it is given and scrolls in its own box, its header in view (a
   * list: the page around it stays still).
   */
  fill?: boolean
  /** Scrolled near the end of the rows, in a filling grid: time for more of them. */
  onNearEnd?: () => void
}

/** How close to the last row, in pixels, more rows are asked for. */
const NEAR_END = 400

interface Selection {
  /** The rows it was made on: another filter or sort drops it, more rows appended do not. */
  rowIds: readonly string[]
  ids: ReadonlySet<string>
  /** Where Shift+arrow and Shift+click ranges start. */
  anchor: number
}

const NO_IDS: ReadonlySet<string> = new Set()

/** A field the user types in, where the arrows belong to the text or a dropdown. */
function inField(target: EventTarget | null): HTMLElement | null {
  const el = target as HTMLElement | null
  return el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ? el : null
}

const PAGE = 10

/**
 * Renders a TanStack table with Mantine's Table. Sorting, filtering and paging
 * are the caller's (server-side); this only draws the rows it is given, and
 * moves a cell cursor over them with the keyboard (arrows, Page Up / Down,
 * Home / End, Enter).
 *
 * Rows are selected with Shift (arrows, Page Up / Down, Ctrl+Home / End, click),
 * Ctrl / Cmd+click and Ctrl / Cmd+A. Ctrl / Cmd+C copies the selected rows, with
 * their header, as an HTML table and as tab-separated text; with no selection,
 * the row the cursor is on. Text the user highlighted in the grid (a double click
 * selects a cell's) is copied as text instead. Esc drops the selection.
 */
export function DataGrid<T>({
  table,
  loading,
  emptyText,
  sortHint,
  onRowOpen: openRow,
  canOpenRow,
  openFallback,
  onActiveCellChange,
  editing,
  rowState,
  onColumnMove,
  rowEmphasis,
  handle,
  onSelectionChange,
  maxRows,
  fill,
  onNearEnd
}: DataGridProps<T>): React.JSX.Element {
  const onRowOpen = editing ? undefined : openRow
  const rows = table.getRowModel().rows
  const columns = table.getVisibleLeafColumns()
  const multiSort = table.getState().sorting.length > 1
  const body = useRef<HTMLTableSectionElement>(null)
  const tableRef = useRef<HTMLTableElement>(null)
  const maxHeight = useRowsMaxHeight(tableRef, maxRows)
  const viewport = useRef<HTMLDivElement>(null)
  const nearEnd = useRef(onNearEnd)
  useEffect(() => {
    nearEnd.current = onNearEnd
  })
  const wantsMore = !!onNearEnd
  // Near the end, on a scroll and after rows came in (they may not fill the box yet).
  useEffect(() => {
    const el = viewport.current
    if (!el || !wantsMore) return
    const check = (): void => {
      if (el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END) nearEnd.current?.()
    }
    check()
    el.addEventListener('scroll', check, { passive: true })
    return () => el.removeEventListener('scroll', check)
  }, [wantsMore, rows.length])
  const [cursor, setCursor] = useState({ row: 0, col: 0 })
  const [dragging, setDragging] = useState<string | null>(null)
  const [drop, setDrop] = useState<{ id: string; side: DropSide } | null>(null)
  const drag: HeaderDrag | undefined = onColumnMove
    ? { dragging, setDragging, drop, setDrop, onColumnMove }
    : undefined
  // Sized columns: a fixed layout. The table fills the width: the last column takes
  // what the others leave (at least its own width); wider than the window, it scrolls.
  const fixed = !!table.options.enableColumnResizing

  // The rows or columns changed (another page, a filter): stay inside them.
  const row = Math.min(cursor.row, Math.max(0, rows.length - 1))
  const col = Math.min(cursor.col, Math.max(0, columns.length - 1))
  const activeRow = rows[row]
  const activeColumn = columns[col]

  const rowIds = rows.map((r) => r.id)
  const [selection, setSelection] = useState<Selection | null>(null)
  const selected = selection && selectionHolds(selection.rowIds, rowIds) ? selection.ids : NO_IDS
  const anchor = selected.size > 0 && selection ? selection.anchor : row

  useEffect(() => {
    onSelectionChange?.(selected.size)
  }, [selected.size, onSelectionChange])

  const selectRange = (from: number, to: number): void => {
    const [a, b] = from <= to ? [from, to] : [to, from]
    setSelection({ rowIds, ids: new Set(rows.slice(a, b + 1).map((r) => r.id)), anchor: from })
  }
  const toggleRow = (index: number): void => {
    const ids = new Set(selected)
    // The first Ctrl+click keeps the row the cursor was on, as in a file list.
    if (ids.size === 0 && activeRow && index !== row) ids.add(activeRow.id)
    const id = rows[index].id
    if (ids.has(id)) ids.delete(id)
    else ids.add(id)
    setSelection({ rowIds, ids, anchor: index })
  }
  const clearSelection = (): void => {
    if (selected.size > 0) setSelection(null)
  }
  const selectAll = (): void => {
    if (rows.length > 0) selectRange(0, rows.length - 1)
  }

  const copyCellOf = (r: TableRow<T>, c: (typeof columns)[number]): CopyCell => {
    const copy = c.columnDef.meta?.copy
    if (copy) return copy(r.original)
    const v = r.getValue(c.id)
    return { text: v == null ? '' : String(v) }
  }
  const copyRows = async (): Promise<number> => {
    const chosen =
      selected.size > 0 ? rows.filter((r) => selected.has(r.id)) : activeRow ? [activeRow] : []
    if (chosen.length === 0) return 0
    const header = (c: (typeof columns)[number]): string => {
      const h = c.columnDef.header
      return c.columnDef.meta?.label ?? (typeof h === 'string' ? h : c.id)
    }
    const copied: CopyTable = {
      columns: columns.map((c) => ({ label: header(c), align: c.columnDef.meta?.align ?? 'left' })),
      rows: chosen.map((r) => columns.map((c) => copyCellOf(r, c)))
    }
    await copyTable(copied)
    return chosen.length
  }
  const copyCell = async (): Promise<void> => {
    if (activeRow && activeColumn) await copyOneCell(copyCellOf(activeRow, activeColumn))
  }

  const selectedIds = (): string[] => rows.filter((r) => selected.has(r.id)).map((r) => r.id)
  /** A row asked for before it was drawn (just loaded): the cursor goes there once it is. */
  const [pendingRow, setPendingRow] = useState<string | null>(null)
  const showRow = (id: string): void => setPendingRow(id)
  if (pendingRow !== null) {
    const index = rows.findIndex((r) => r.id === pendingRow)
    if (index >= 0) {
      setPendingRow(null)
      setCursor((c) => ({ row: index, col: c.col }))
    }
  }
  const [pendingRestore, setPendingRestore] = useState<GridPosition | null>(null)
  /** The scroll to put back once the restored cursor is drawn (after its scrollIntoView). */
  const [scrollBack, setScrollBack] = useState<{ top: number } | null>(null)
  if (pendingRestore !== null && rows.length > 0) {
    const index =
      pendingRestore.rowId === null ? -1 : rows.findIndex((r) => r.id === pendingRestore.rowId)
    setPendingRestore(null)
    setCursor({ row: Math.max(0, index), col: pendingRestore.col })
    setScrollBack({ top: pendingRestore.scrollTop })
  }
  const position = (): GridPosition => ({
    rowId: rows[row]?.id ?? null,
    col,
    scrollTop: viewport.current?.scrollTop ?? 0
  })
  useImperativeHandle(handle, () => ({
    copyRows,
    copyCell,
    selectAll,
    selectedIds,
    showRow,
    position,
    restore: setPendingRestore
  }))

  useEffect(() => {
    onActiveCellChange?.(
      activeRow && activeColumn ? { row: activeRow, columnId: activeColumn.id } : null
    )
  }, [activeRow, activeColumn, onActiveCellChange])

  useEffect(() => {
    body.current
      ?.querySelector(`[data-row="${row}"] [data-col="${col}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [row, col])
  // After the cursor's own scrolling into view: the rows as they were scrolled.
  useEffect(() => {
    if (scrollBack && viewport.current) viewport.current.scrollTop = scrollBack.top
  }, [scrollBack])

  const move = (r: number, c: number): void =>
    setCursor({
      row: Math.max(0, Math.min(rows.length - 1, r)),
      col: Math.max(0, Math.min(columns.length - 1, c))
    })

  // Edit mode: the cursor's cell takes the focus, if the focus is in the grid already.
  useEffect(() => {
    const table = body.current?.closest('table')
    if (!editing || !table || !table.contains(document.activeElement)) return
    const cell = body.current?.querySelector<HTMLElement>(`[data-row="${row}"] [data-col="${col}"]`)
    if (!cell || cell.contains(document.activeElement)) return
    const input = cell.querySelector<HTMLElement>('input:not([type=hidden]), textarea, button')
    ;(input ?? table).focus()
  }, [editing, row, col])

  const onKeyDown = (e: React.KeyboardEvent): void => {
    const field = inField(e.target)
    const mod = isMac ? e.metaKey : e.ctrlKey
    // Copy and select all, when the grid has the focus (in a field they are the field's).
    if (!field && mod && !e.altKey && !e.shiftKey) {
      const key = e.key.toLowerCase()
      if (key === 'c') {
        // Text highlighted in the grid: the native copy takes it (the Edit menu's Copy).
        const text = window.getSelection()
        const table = e.currentTarget as HTMLElement
        if (text && !text.isCollapsed && text.anchorNode && table.contains(text.anchorNode)) return
        e.preventDefault()
        void copyRows()
        return
      }
      if (key === 'a') {
        e.preventDefault()
        selectAll()
        return
      }
    }
    if (!field && e.key === 'Escape' && selected.size > 0) {
      // Only the selection: a modal around the grid stays open.
      e.preventDefault()
      e.stopPropagation()
      clearSelection()
      return
    }
    if (field) {
      if (!editing || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
      // A dropdown open, or a multi-line text: the keys are the field's.
      if (field.getAttribute('aria-expanded') === 'true' || field.tagName === 'TEXTAREA') return
      const step = e.key === 'ArrowDown' || e.key === 'Enter' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      if (step === 0 || rows.length === 0) return
      e.preventDefault()
      move(row + step, col)
      return
    }
    if (e.altKey || e.metaKey || (e.ctrlKey && e.key !== 'Home' && e.key !== 'End')) return
    const last = rows.length - 1
    // Where a key goes: [row, column]. Moving to another row with Shift selects the range.
    const targets: Record<string, () => [number, number]> = {
      ArrowDown: () => [row + 1, col],
      ArrowUp: () => [row - 1, col],
      ArrowRight: () => [row, col + 1],
      ArrowLeft: () => [row, col - 1],
      PageDown: () => [row + PAGE, col],
      PageUp: () => [row - PAGE, col],
      // Home / End: the row's first or last cell; with Ctrl, the first or last row.
      Home: () => (e.ctrlKey ? [0, col] : [row, 0]),
      End: () => (e.ctrlKey ? [last, col] : [row, columns.length - 1])
    }
    if (rows.length === 0) return
    if (e.key === 'Enter') {
      e.preventDefault()
      if (editing) move(row + 1, col)
      else if (activeRow) onRowOpen?.(activeRow)
      return
    }
    const target = targets[e.key]
    if (!target) return
    e.preventDefault()
    const [r, c] = target()
    const nextRow = Math.max(0, Math.min(last, r))
    if (e.shiftKey) {
      if (nextRow !== row) selectRange(anchor, nextRow)
    } else if (nextRow !== row) {
      clearSelection()
    }
    move(r, c)
  }

  /** A click in view mode: Shift extends from the anchor, Ctrl / Cmd adds or drops a row. */
  const onCellMouseDown = (e: React.MouseEvent, ri: number, ci: number): void => {
    if (!editing && e.button === 0) {
      if (e.shiftKey) {
        // No text selection: the rows are what is selected. The grid keeps the focus.
        e.preventDefault()
        ;(e.currentTarget.closest('table') as HTMLElement | null)?.focus()
        selectRange(anchor, ri)
      } else if (isMac ? e.metaKey : e.ctrlKey) {
        e.preventDefault()
        ;(e.currentTarget.closest('table') as HTMLElement | null)?.focus()
        toggleRow(ri)
      } else {
        clearSelection()
      }
    }
    setCursor({ row: ri, col: ci })
  }

  /** A double click in view mode selects the whole cell's text (the browser takes one word). */
  const onCellDoubleClick = (e: React.MouseEvent<HTMLElement>): void => {
    if (editing || e.shiftKey || e.ctrlKey || e.metaKey) return
    const text = window.getSelection()
    if (!text) return
    const range = document.createRange()
    range.selectNodeContents(e.currentTarget)
    text.removeAllRanges()
    text.addRange(range)
  }

  return (
    <Box pos="relative" className={fill ? classes.fill : undefined}>
      <LoadingOverlay visible={!!loading} />
      <Table.ScrollContainer
        minWidth={fixed ? table.getTotalSize() : columns.length * 120}
        maxHeight={maxHeight}
        className={fill ? classes.fillScroll : undefined}
        // The sideways scrollbar shows whenever columns are cut, not only on hover.
        scrollAreaProps={{
          type: 'auto',
          viewportRef: viewport,
          // Filling: the rows scroll here too, beside the header, not under it.
          ...(fill ? { offsetScrollbars: true } : {})
        }}
      >
        <Table
          ref={tableRef}
          stickyHeader
          // In its own scrolling box: the header sticks to the box's top, not the page's.
          stickyHeaderOffset={maxHeight !== undefined || fill ? 0 : undefined}
          className={classes.grid}
          style={
            fixed
              ? { tableLayout: 'fixed', width: '100%', minWidth: table.getTotalSize() }
              : undefined
          }
          data-fixed={fixed || undefined}
          data-editing={editing || undefined}
          tabIndex={0}
          // What a page focuses when it opens: the arrows work at once.
          data-page-focus
          // In a modal: Esc drops the selection, not the modal (Mantine reads this first).
          data-mantine-stop-propagation={selected.size > 0 || undefined}
          onKeyDown={onKeyDown}
          aria-rowcount={rows.length}
        >
          {/* A fixed layout takes its widths from here; header widths are ignored. */}
          {fixed && (
            <colgroup>
              {columns.map((c, i) => (
                // No width on the last: a fixed layout gives it the rest of the table.
                <col
                  key={c.id}
                  style={i < columns.length - 1 ? { width: c.getSize() } : undefined}
                />
              ))}
            </colgroup>
          )}
          <Table.Thead>
            {table.getHeaderGroups().map((group) => (
              <Table.Tr key={group.id}>
                {group.headers.map((header) => (
                  <HeaderCell
                    key={header.id}
                    header={header}
                    sortHint={sortHint}
                    multiSort={multiSort}
                    drag={drag}
                  />
                ))}
              </Table.Tr>
            ))}
          </Table.Thead>
          <Table.Tbody ref={body}>
            {rows.map((r, ri) => (
              <Table.Tr
                key={r.id}
                data-row={ri}
                data-active={ri === row || undefined}
                data-selected={selected.has(r.id) || undefined}
                data-emphasis={rowEmphasis?.(r) || undefined}
                aria-selected={selected.size > 0 ? selected.has(r.id) : undefined}
                data-state={editing ? rowState?.(r) : undefined}
              >
                {r.getVisibleCells().map((cell, ci) => {
                  const opens = !!onRowOpen && ci === 0 && (canOpenRow?.(r) ?? true)
                  const value = cell.getValue()
                  const fallback =
                    opens && (value == null || value === '') ? openFallback?.(r) : undefined
                  const content =
                    fallback ?? flexRender(cell.column.columnDef.cell, cell.getContext())
                  return (
                    <Table.Td
                      key={cell.id}
                      data-col={ci}
                      data-active={(ri === row && ci === col) || undefined}
                      onMouseDown={(e) => onCellMouseDown(e, ri, ci)}
                      onDoubleClick={onCellDoubleClick}
                      // Tab into a cell's input moves the cursor there.
                      onFocus={() => (ri !== row || ci !== col) && setCursor({ row: ri, col: ci })}
                      style={{ textAlign: cell.column.columnDef.meta?.align ?? 'left' }}
                    >
                      {opens ? (
                        // Only the text opens (as in Business Central): the rest of the
                        // cell selects it, like any other cell.
                        <span
                          className={classes.opens}
                          data-fallback={fallback !== undefined || undefined}
                          onClick={(e) => {
                            // A click with a modifier selects; only a plain one opens.
                            if (!e.shiftKey && !e.ctrlKey && !e.metaKey) onRowOpen(r)
                          }}
                        >
                          {content}
                        </span>
                      ) : (
                        content
                      )}
                    </Table.Td>
                  )
                })}
              </Table.Tr>
            ))}
          </Table.Tbody>
          {/* Totals: the columns' footers, when any column has one. */}
          {rows.length > 0 && columns.some((c) => c.columnDef.footer !== undefined) && (
            <Table.Tfoot className={classes.footer}>
              {table.getFooterGroups().map((group) => (
                <Table.Tr key={group.id}>
                  {group.headers.map((h) => (
                    <Table.Td
                      key={h.id}
                      style={{ textAlign: h.column.columnDef.meta?.align ?? 'left' }}
                    >
                      {h.isPlaceholder
                        ? null
                        : flexRender(h.column.columnDef.footer, h.getContext())}
                    </Table.Td>
                  ))}
                </Table.Tr>
              ))}
            </Table.Tfoot>
          )}
        </Table>
      </Table.ScrollContainer>
      {rows.length === 0 && !loading && (
        <Center py="xl">
          <Text c="dimmed">{emptyText}</Text>
        </Center>
      )}
    </Box>
  )
}
