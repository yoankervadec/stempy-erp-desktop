import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Stack,
  Text,
  TextInput
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from '@tanstack/react-router'
import { keepListPosition, listPositionOf } from './listPositions'
import { ActionDialog, type ActionResult } from '../actions/ActionDialog'
import { BulkActionDialog } from '../actions/BulkActionDialog'
import { PrintDialog } from '../record/PrintDialog'
import type { Condition, Id, MetaAction, MetaResource, Row } from '../api/types'
import { listOpening, listQueryOptions, listSpec } from './listQuery'
import { useRecordStack, type ListNav } from '../record/recordStackContext'
import { isTableWindow, openWindow, useTableWindowPin } from '../platform/windowKind'
import { PinIcon } from '../shell/PinIcon'
import { copyCellOf } from '../grid/clipboard'
import { DataGrid, type ActiveCell, type GridHandle } from '../grid/DataGrid'
import { openFallbackOf } from '../grid/openFallback'
import { gridCommands } from '../grid/gridCommands'
import { alignOf, formatCount, formatValue } from '../platform/format'
import { resourcePageId } from '../platform/menu'
import { useLanguage, useMeta } from '../platform/meta'
import { isBoolean, usePreference } from '../platform/preferences'
import { useSessionInfo } from '../platform/session'
import { useExport } from '../platform/useExport'
import { useUnsavedGuard } from '../platform/unsaved'
import { usePresence } from '../platform/usePresence'
import { useText } from '../platform/useText'
import { ErrorAlert } from '../shell/ErrorAlert'
import { Page, type ActionGroups } from '../shell/Page'
import { ColumnsPanel } from './ColumnsPanel'
import { FilterPane } from './FilterPane'
import { FilterError, localToday, type Plan } from './filterExpression'
import { countFiltered, resolveWhere } from './filterLookup'
import type { ViewsControl } from './ViewsSection'
import {
  EMPTY_VIEWS,
  isListViews,
  newViewId,
  readViews,
  sameAsView,
  toApplied,
  toSaved,
  toSort,
  viewsKey,
  type ListView
} from './views'
import {
  defaultWidth,
  EMPTY_LAYOUT,
  isListLayout,
  MAX_WIDTH,
  MIN_WIDTH,
  moveColumn,
  resolveOrder,
  resolveSorting,
  resolveVisibility,
  resolveWidths,
  type ListLayout
} from './layout'
import { ListCell } from './ListCell'
import { canEditInList, canEditList, ListEditorContext, useListEditor } from './useListEditor'
import classes from './ListScreen.module.css'
import {
  filterableFields,
  filterChoices,
  MAX_FILTERS,
  toPlan,
  type AppliedFilter,
  type FilterChoice
} from './filters'

/** A window with an arrow out of it: open the table in its own window. */
function WindowIcon(): React.JSX.Element {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden>
      <path d="M1.5 3.5h7v9h-7zM1.5 5.5h7" stroke="currentColor" strokeWidth="1.2" fill="none" />
      <path d="M8 1.5h4.5V6M12.5 1.5 7.5 6.5" stroke="currentColor" strokeWidth="1.2" fill="none" />
    </svg>
  )
}

/** One empty list for every render: a new [] each time would look like new rows. */
const NO_ROWS: Row[] = []
const MAX_SORT_KEYS = 3

/**
 * The generic list of one resource: columns from /meta, and every sort,
 * filter, search and page done by the server with QUERY. Rows come in chunks as
 * the list is scrolled to its end (page.hasMore); the total beside them comes
 * from QUERY {path}/count.
 */
export function ListScreen({
  resource,
  linkFilter
}: {
  resource: MetaResource
  /**
   * Opened from a link (a drill-down, Navigate, a cue): these conditions are its
   * filters, and no saved view is applied.
   */
  linkFilter?: Condition[]
}): React.JSX.Element {
  const t = useText()
  const language = useLanguage()
  const stack = useRecordStack()

  const [onTop, setOnTop] = useTableWindowPin()
  const [action, setAction] = useState<MetaAction | null>(null)
  const listActions = resource.actions.filter((a) => a.scope === 'resource')
  // Actions on the selected rows (posting invoices), and printing them as one PDF.
  const bulkActions = resource.actions.filter((a) => a.bulk)
  const [bulkRun, setBulkRun] = useState<{ action: MetaAction; ids: Id[] } | null>(null)
  const [bulkPrintIds, setBulkPrintIds] = useState<Id[] | null>(null)
  /** Every record opens in a modal over the list. */
  const open = (id: Id | null): void => {
    stack?.open(resource.key, id)
  }

  // The user's layout of this list (columns, sort, page size), over the server's defaults.
  const [layout, setLayout] = usePreference(`list.${resource.key}`, EMPTY_LAYOUT, isListLayout)
  const patchLayout = (patch: Partial<ListLayout>): void => setLayout((l) => ({ ...l, ...patch }))
  const order = useMemo(() => resolveOrder(resource, layout.order), [resource, layout.order])
  const visibility = useMemo(
    () => resolveVisibility(resource, layout.visible),
    [resource, layout.visible]
  )
  const widths = useMemo(() => resolveWidths(resource, layout.widths), [resource, layout.widths])
  const sorting = useMemo(() => resolveSorting(resource, layout.sort), [resource, layout.sort])
  // Saved views (filters, search, sort), per company; the list opens on the last one used.
  const { companyId } = useSessionInfo()
  const [storedViews, setStoredViews] = usePreference(
    viewsKey(resource.key, companyId ?? 0),
    EMPTY_VIEWS,
    isListViews
  )
  const savedViews = useMemo(() => readViews(resource, storedViews), [resource, storedViews])
  // Back (or Forward) to this history entry: the list as it was left (list/listPositions.ts).
  // Its history entry: the one it opened on, or one that replaced it on this page. As
  // it is left it is drawn once more with the next page's location: not its entry.
  const location = useLocation()
  const [listPath] = useState(location.pathname)
  const entryNow = location.state.__TSR_key ?? location.state.key
  const [entry, setEntry] = useState(entryNow)
  if (location.pathname === listPath && entryNow !== entry) setEntry(entryNow)
  const positionKey = entry ? `${entry}:${resource.key}` : null
  const [returning] = useState(() => (positionKey ? listPositionOf(positionKey) : undefined))
  // What it opens on: as its route's loader asked for it (list/listQuery.ts), else as
  // it was left.
  const [opening] = useState(
    () => returning ?? listOpening(resource, savedViews, linkFilter, language)
  )
  const [activeViewId, setActiveViewId] = useState<string | null>(opening.activeViewId)
  const activeView = savedViews.views.find((v) => v.id === activeViewId)
  const [filters, setFilters] = useState<AppliedFilter[]>(opening.filters)
  // Shared by every list.
  const [paneOpen, setPaneOpen] = usePreference('list.filterPaneOpen', true, isBoolean)
  const canFilter = filterableFields(resource).length > 0
  // The pane slides in and out as it is shown or hidden (not as the list opens).
  const pane = usePresence(canFilter && paneOpen)
  const [activeCell, setActiveCell] = useState<ActiveCell<Row> | null>(null)
  const grid = useRef<GridHandle>(null)
  const [selectedCount, setSelectedCount] = useState(0)
  const [searchInput, setSearchInput] = useState(opening.search)
  const [search] = useDebouncedValue(searchInput.trim(), 300)

  // Left: kept for this history entry. Read before the grid goes (a layout effect's
  // cleanup runs before its children's).
  const leaving = useRef({
    positionKey,
    activeViewId,
    filters,
    search: searchInput,
    handle: null as GridHandle | null
  })
  useEffect(() => {
    // The grid's handle of this render (a new one each time).
    leaving.current = {
      positionKey,
      activeViewId,
      filters,
      search: searchInput,
      handle: grid.current
    }
  })
  useLayoutEffect(
    () => () => {
      const { positionKey: key, handle, ...opening } = leaving.current
      const at = handle?.position()
      if (key && at) keepListPosition(key, { ...opening, grid: at })
    },
    []
  )
  useEffect(() => {
    if (returning) grid.current?.restore(returning.grid)
  }, [returning])

  // The filters as conditions: an expression that cannot be read (a saved view
  // the resource has changed under) stops the list with its message.
  const meta = useMeta()
  const today = localToday()
  const planned = useMemo((): { plan?: Plan; error?: string } => {
    try {
      return { plan: toPlan(resource, filters, { today, resources: meta.resources }) }
    } catch (e) {
      return { error: e instanceof FilterError ? t(e.key, e.params) : String(e) }
    }
  }, [resource, filters, today, meta.resources, t])

  const spec = listSpec(resource, sorting, search)

  // Another sort, filter or search starts again at the first chunk (another key).
  const list = useInfiniteQuery({
    ...listQueryOptions(resource, meta.resources, spec, planned.plan, (e) => t(e.key, e.params)),
    enabled: !planned.error,
    placeholderData: keepPreviousData
  })
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list

  // The total of the filtered list, beside its rows. Under the list's key, so what
  // refreshes the list (a record saved) counts again; scrolling does not.
  const total = useQuery({
    queryKey: ['list', resource.key, 'count', planned.plan ?? null, spec.search ?? null],
    queryFn: () =>
      countFiltered(resource, meta.resources, spec.search, planned.plan, (e) => t(e.key, e.params)),
    enabled: !planned.error,
    retry: false
  })
  /** The rows and their total asked again: after a refresh, an action, a bulk run. */
  const reload = (): void => {
    void list.refetch()
    void total.refetch()
  }

  const listRows = useMemo(
    () => (list.data ? list.data.pages.flatMap((p) => p.data) : NO_ROWS),
    [list.data]
  )
  // Scrolled near the end of the rows (in the grid's own box): the next chunk.
  const more = (): void => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }

  // Cmd+Up / Cmd+Down in a record opened over this list: its rows, as filtered and
  // sorted now, the next ones loaded past the last. Read through a ref: the stack
  // keeps the same object while the rows change.
  const navState = useRef({ rows: listRows, hasNextPage, fetchNextPage })
  useEffect(() => {
    navState.current = { rows: listRows, hasNextPage, fetchNextPage }
  })
  useEffect(() => {
    if (!stack) return
    const indexOf = (rows: Row[], id: Id): number =>
      rows.findIndex((r) => r[resource.idField] === id)
    const nav: ListNav = {
      has: (id, dir) => {
        const { rows, hasNextPage } = navState.current
        const i = indexOf(rows, id)
        if (i < 0) return false
        return dir < 0 ? i > 0 : i < rows.length - 1 || hasNextPage
      },
      step: async (id, dir) => {
        let { rows } = navState.current
        const i = indexOf(rows, id)
        if (i < 0) return null
        if (dir > 0 && i === rows.length - 1 && navState.current.hasNextPage) {
          const answer = await navState.current.fetchNextPage()
          rows = answer.data ? answer.data.pages.flatMap((p) => p.data) : rows
        }
        const next = rows[i + dir]
        return next ? (next[resource.idField] as Id) : null
      },
      show: (id) => grid.current?.showRow(String(id))
    }
    stack.setListNav(resource.key, nav)
    return () => stack.setListNav(resource.key, null)
  }, [stack, resource.key, resource.idField])
  const titleField = resource.fields.find((f) => f.name === resource.title)
  const editor = useListEditor(resource, listRows, {
    conflict: t('conflictTitle'),
    rowLabel: (row) =>
      (titleField && formatValue(titleField, row[titleField.name], row, language)) ||
      String(row[resource.idField])
  })
  const editable = canEditList(resource) && resource.fields.some(canEditInList)
  // What the grid shows: each row as last saved here, if newer than the list's copy.
  const data = useMemo(() => listRows.map(editor.shown), [listRows, editor.shown])

  // Read by callbacks that must keep their identity (the grid's, the unsaved guard's).
  const editorRef = useRef(editor)
  useEffect(() => {
    editorRef.current = editor
  })

  // NAV: a changed row is saved when the cursor leaves it.
  const lastRowKey = useRef<string | null>(null)
  const onActiveCellChange = useCallback((cell: ActiveCell<Row> | null) => {
    setActiveCell(cell)
    const ed = editorRef.current
    const key = cell ? ed.keyOf(cell.row.original) : null
    const previous = lastRowKey.current
    lastRowKey.current = key
    if (ed.editing && previous && previous !== key) void ed.saveRow(previous)
  }, [])

  // Leaving the list (another page, company, language) saves its edited rows first.
  useUnsavedGuard({
    dirty: () => editorRef.current.dirty,
    save: () => editorRef.current.saveAll(),
    discard: () => editorRef.current.discard()
  })

  const leaveEditMode = async (): Promise<void> => {
    if (await editor.saveAll()) editor.setEditing(false)
  }

  const columns = useMemo<ColumnDef<Row>[]>(
    () =>
      resource.fields.map((f) => ({
        id: f.name,
        accessorFn: (row) => row[f.name],
        header: f.label,
        enableSorting: f.sortable,
        enableHiding: true,
        size: defaultWidth(f),
        minSize: MIN_WIDTH,
        maxSize: MAX_WIDTH,
        meta: {
          align: alignOf(f.type),
          label: f.label,
          copy: (row: Row) => copyCellOf(f, row[f.name], row, language)
        },
        cell: ({ row }) => <ListCell field={f} row={row.original} />
      })),
    [resource, language]
  )

  // TanStack Table returns a mutable instance the React Compiler can't memoize; it
  // re-renders correctly without memoization, so the compiler skipping this is fine.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    getRowId: (row, index) => String(row[resource.idField] ?? index),
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualFiltering: true,
    manualPagination: true,
    enableMultiSort: true,
    maxMultiSortColCount: MAX_SORT_KEYS,
    sortDescFirst: false,
    enableColumnResizing: true,
    columnResizeMode: 'onChange',
    state: { sorting, columnVisibility: visibility, columnOrder: order, columnSizing: widths },
    onSortingChange: (u) => {
      const next = typeof u === 'function' ? u(sorting) : u
      patchLayout({ sort: next.map((s) => ({ field: s.id, dir: s.desc ? 'desc' : 'asc' })) })
    },
    onColumnVisibilityChange: (u) =>
      patchLayout({ visible: typeof u === 'function' ? u(visibility) : u }),
    onColumnSizingChange: (u) => patchLayout({ widths: typeof u === 'function' ? u(widths) : u })
  })

  const moveBy = (id: string, step: -1 | 1): void => {
    const target = order[order.indexOf(id) + step]
    if (target) patchLayout({ order: moveColumn(order, id, target, step < 0 ? 'before' : 'after') })
  }
  // Back to the server's columns; the sort and page size stay.
  const resetColumns = (): void =>
    patchLayout({ order: undefined, visible: undefined, widths: undefined })

  const writeViews = (views: ListView[], last: string | null): void =>
    setStoredViews({ views, ...(last ? { last } : {}) })
  const shownNow = (): Omit<ListView, 'id' | 'name'> => ({
    filters: toSaved(filters),
    ...(searchInput.trim() ? { search: searchInput.trim() } : {}),
    sort: toSort(sorting)
  })
  const viewsControl: ViewsControl = {
    views: savedViews.views,
    activeId: activeView?.id ?? null,
    // "All" too: it is modified once a filter or a search narrows it.
    modified: activeView
      ? !sameAsView(activeView, filters, searchInput.trim(), sorting)
      : filters.length > 0 || searchInput.trim() !== '',
    select: (id) => {
      const view = savedViews.views.find((v) => v.id === id)
      setActiveViewId(view?.id ?? null)
      setFilters(toApplied(view))
      setSearchInput(view?.search ?? '')
      if (view?.sort) patchLayout({ sort: view.sort })
      writeViews(savedViews.views, view?.id ?? null)
    },
    saveAs: (name) => {
      const view: ListView = { id: newViewId(), name, ...shownNow() }
      setActiveViewId(view.id)
      writeViews([...savedViews.views, view], view.id)
    },
    save: () => {
      if (!activeView) return
      writeViews(
        savedViews.views.map((v) => (v.id === activeView.id ? { ...v, ...shownNow() } : v)),
        activeView.id
      )
    },
    rename: (name) => {
      if (!activeView) return
      writeViews(
        savedViews.views.map((v) => (v.id === activeView.id ? { ...v, name } : v)),
        activeView.id
      )
    },
    remove: () => {
      if (!activeView) return
      setActiveViewId(null)
      writeViews(
        savedViews.views.filter((v) => v.id !== activeView.id),
        null
      )
    }
  }

  const rows = listRows

  // Alt+F3, as in NAV: filter the list on the value of the cell the cursor is on. It
  // replaces a filter already on that field.
  const cellFilter = ((): AppliedFilter[] | null => {
    if (!activeCell) return null
    const field = filterableFields(resource).find((f) => f.name === activeCell.columnId)
    if (!field) return null
    const value = activeCell.row.original[field.name]
    const choices = filterChoices(field)
    const choice: FilterChoice | null =
      value == null
        ? choices.includes('isEmpty')
          ? 'isEmpty'
          : null
        : choices.includes('equals')
          ? 'equals'
          : null
    if (!choice) return null
    const others = filters.filter((f) => f.field !== field.name)
    if (others.length >= MAX_FILTERS) return null
    return [
      ...others,
      {
        id: `cell:${field.name}`,
        field: field.name,
        choice,
        value: value ?? undefined,
        display: value == null ? '' : formatValue(field, value, activeCell.row.original, language)
      }
    ]
  })()

  // The list as it is filtered, searched, sorted and shown (its visible columns
  // in their order), as a file: every matching row, not only this page.
  const exporter = useExport(
    ['xlsx', 'csv', 'pdf'],
    async (format) => {
      const where = await resolveWhere(meta.resources, planned.plan, (e) => t(e.key, e.params))
      if (where === 'none') return null
      return {
        method: 'QUERY',
        path: `${resource.path}/export`,
        query: { format },
        body: {
          ...(where === 'all' ? {} : { where }),
          sort: spec.sort,
          ...(spec.search ? { search: spec.search } : {}),
          columns: table
            .getVisibleLeafColumns()
            .map((c) => c.id)
            .slice(0, 100)
        }
      }
    },
    !!planned.error
  )

  /** The selected rows' ids, as the server knows them. */
  const selectedIds = (): Id[] =>
    (grid.current?.selectedIds() ?? []).map(Number).filter((n) => Number.isSafeInteger(n))
  /** A row as the user knows it (its number), for what a bulk run refused or left out. */
  const titleOf = (id: Id): string => {
    const row = listRows.find((r) => r[resource.idField] === id)
    return (
      (row && titleField && formatValue(titleField, row[titleField.name], row, language)) ||
      String(id)
    )
  }
  const noSelection = selectedCount === 0
  const selectionTitle = noSelection
    ? t('selectRowsFirst')
    : t('bulkRows', { count: selectedCount })
  const bulkGroup = [
    ...bulkActions.map((a) => ({
      key: `bulk:${a.name}`,
      label: noSelection ? a.label : `${a.label} (${selectedCount})`,
      disabled: noSelection || editor.dirty,
      title: selectionTitle,
      onClick: () => {
        const ids = selectedIds()
        if (ids.length > 0) setBulkRun({ action: a, ids })
      }
    })),
    ...(resource.printBulk
      ? [
          {
            key: 'printSelected',
            label: t('printSelected'),
            disabled: noSelection,
            title: selectionTitle,
            onClick: () => {
              const ids = selectedIds()
              if (ids.length > 0) setBulkPrintIds(ids)
            }
          }
        ]
      : [])
  ]

  const actions: ActionGroups = [
    resource.can.create
      ? [{ key: 'new', label: t('new'), hotkey: 'mod+n', onClick: () => open(null) }]
      : [],
    // The resource's own actions, as /meta names them.
    listActions.map((a) => ({
      key: `action:${a.name}`,
      label: a.label,
      onClick: () => setAction(a)
    })),
    bulkGroup,
    editable
      ? editor.editing
        ? [
            ...(editor.dirty
              ? [{ key: 'discard', label: t('discardChanges'), onClick: editor.discard }]
              : []),
            {
              key: 'editList',
              label: t('viewList'),
              hotkey: 'mod+e',
              onClick: () => void leaveEditMode()
            }
          ]
        : [
            {
              key: 'editList',
              label: t('editList'),
              hotkey: 'mod+e',
              onClick: () => editor.setEditing(true)
            }
          ]
      : [],
    exporter.actions,
    [
      {
        key: 'refresh',
        label: t('refresh'),
        hotkey: 'f5',
        loading: list.isFetching,
        onClick: reload
      }
    ]
  ]

  const tools = (
    <>
      {canFilter && (
        <Button
          variant={paneOpen ? 'light' : 'default'}
          aria-pressed={paneOpen}
          onClick={() => setPaneOpen((o) => !o)}
        >
          {t('filters')}
          {filters.length > 0 && ` (${filters.length})`}
        </Button>
      )}
      {resource.searchable && (
        <TextInput
          placeholder={t('search')}
          aria-label={t('search')}
          w={220}
          maxLength={100}
          value={searchInput}
          onChange={(e) => setSearchInput(e.currentTarget.value)}
        />
      )}
      <ColumnsPanel table={table} order={order} onMove={moveBy} onReset={resetColumns} />
      {isTableWindow && (
        <ActionIcon
          variant={onTop ? 'filled' : 'default'}
          size={26}
          aria-label={t('keepOnTop')}
          aria-pressed={onTop}
          title={onTop ? t('stopKeepingOnTop') : t('keepOnTop')}
          onClick={() => setOnTop(!onTop)}
        >
          <PinIcon pinned={onTop} />
        </ActionIcon>
      )}
      {!isTableWindow && (
        <ActionIcon
          variant="default"
          size={26}
          aria-label={t('openTableWindow')}
          title={t('openTableWindow')}
          onClick={() => openWindow(`/r/${resource.key}`, 'table')}
        >
          <WindowIcon />
        </ActionIcon>
      )}
    </>
  )

  return (
    <Page
      bare={isTableWindow}
      title={resource.label}
      favourite={resourcePageId(resource.key)}
      badge={
        activeView && (
          <Badge title={viewsControl.modified ? t('viewModified') : undefined}>
            {activeView.name}
            {viewsControl.modified && ' *'}
          </Badge>
        )
      }
      actions={actions}
      tools={tools}
      commands={[
        ...(canFilter
          ? [
              {
                id: 'filters',
                label: paneOpen ? t('hideFilters') : t('showFilters'),
                hotkey: 'shift+f3',
                run: () => setPaneOpen((o) => !o)
              },
              {
                id: 'filterOnCell',
                label: t('filterOnValue'),
                hotkey: 'alt+f3',
                disabled: !cellFilter,
                run: () => cellFilter && setFilters(cellFilter)
              }
            ]
          : []),
        ...gridCommands(t, grid, selectedCount, rows.length),
        { id: 'resetColumns', label: t('resetColumns'), run: resetColumns },
        ...(isTableWindow
          ? [
              {
                id: 'keepOnTop',
                label: onTop ? t('stopKeepingOnTop') : t('keepOnTop'),
                run: () => setOnTop(!onTop)
              }
            ]
          : [
              {
                id: 'openTableWindow',
                label: t('openTableWindow'),
                run: () => openWindow(`/r/${resource.key}`, 'table')
              }
            ]),
        ...(canFilter
          ? [
              {
                id: 'view:all',
                label: `${t('view')}: ${t('allRecords')}`,
                run: () => viewsControl.select(null)
              },
              ...savedViews.views.map((v) => ({
                id: `view:${v.id}`,
                label: `${t('view')}: ${v.name}`,
                run: () => viewsControl.select(v.id)
              }))
            ]
          : [])
      ]}
      flush
    >
      {pane.mounted && (
        <div
          className={classes.paneSlot}
          data-anim={pane.anim}
          onAnimationEnd={(e) => e.target === e.currentTarget && pane.done()}
        >
          <FilterPane
            resource={resource}
            filters={filters}
            onChange={setFilters}
            onClose={() => setPaneOpen(false)}
            views={viewsControl}
          />
        </div>
      )}
      <Stack gap="sm" className={classes.content}>
        {planned.error && (
          <Alert color="red" p="xs">
            {planned.error}
          </Alert>
        )}
        {list.isError && <ErrorAlert error={list.error} onRetry={() => list.refetch()} />}
        {exporter.error != null && (
          <ErrorAlert
            error={exporter.error}
            onRetry={exporter.retry}
            onClose={exporter.clear}
            alternative={exporter.fallback}
          />
        )}

        {editor.problems.length > 0 && (
          <Alert color="red" title={t('rowsNotSaved')} p="xs">
            <Stack gap={4}>
              {editor.problems.map(([key, p]) => (
                <Group key={key} gap="xs" wrap="nowrap" justify="space-between">
                  <Text size="sm">
                    <b>{p.title}</b>
                    {' - '}
                    {[
                      ...Object.entries(p.fields).map(
                        ([name, m]) =>
                          `${resource.fields.find((f) => f.name === name)?.label ?? name}: ${m}`
                      ),
                      p.message
                    ]
                      .filter(Boolean)
                      .join(' - ')}
                  </Text>
                  {editor.conflicts.some(([k]) => k === key) && (
                    <Group gap="xs" wrap="nowrap">
                      <Button variant="default" onClick={() => editor.reload(key)}>
                        {t('reload')}
                      </Button>
                      <Button variant="default" onClick={() => editor.keepMine(key)}>
                        {t('keepMine')}
                      </Button>
                    </Group>
                  )}
                </Group>
              ))}
            </Stack>
          </Alert>
        )}

        <ListEditorContext.Provider value={editor}>
          <DataGrid
            table={table}
            // A new sort, filter or search; the next chunk shows its own loader below.
            loading={list.isFetching && !isFetchingNextPage}
            emptyText={t('noRows')}
            sortHint={t('sortHint')}
            onRowOpen={(row) => open(row.original[resource.idField] as Id)}
            openFallback={(row) => openFallbackOf(row.original[resource.idField])}
            onActiveCellChange={onActiveCellChange}
            handle={grid}
            fill
            onNearEnd={more}
            onSelectionChange={setSelectedCount}
            onColumnMove={(id, target, side) =>
              patchLayout({ order: moveColumn(order, id, target, side) })
            }
            editing={editor.editing}
            rowState={(row) =>
              editor.isSaving(row.original)
                ? 'saving'
                : editor.problem(row.original)
                  ? 'error'
                  : editor.isDirty(row.original)
                    ? 'dirty'
                    : undefined
            }
          />
        </ListEditorContext.Provider>

        {isFetchingNextPage && <Loader size="xs" mx="auto" />}

        {/* The count, at the window's bottom below the rows' own box. */}
        <Text size="sm" c="dimmed" className={classes.footer}>
          {rows.length > 0 &&
            (total.data
              ? t('rowsRangeOf', {
                  from: 1,
                  to: rows.length,
                  total: formatCount(total.data, language)
                })
              : t('rowsRange', { from: 1, to: rows.length }))}
          {selectedCount > 0 && ` - ${t('rowsSelected', { count: selectedCount })}`}
        </Text>

        {bulkRun && bulkRun.action.bulk && (
          <BulkActionDialog
            action={bulkRun.action}
            bulk={bulkRun.action.bulk}
            ids={bulkRun.ids}
            titleOf={titleOf}
            onClose={() => setBulkRun(null)}
            onRan={reload}
          />
        )}
        {bulkPrintIds && resource.printBulk && (
          <PrintDialog
            resource={resource}
            bulk={{
              ...resource.printBulk,
              ids: bulkPrintIds,
              titleOf,
              onSkipped: reload
            }}
            onClose={() => setBulkPrintIds(null)}
          />
        )}
        {action && (
          <ActionDialog
            action={action}
            recordId={null}
            confirmText={null}
            onClose={() => setAction(null)}
            onDone={(result: ActionResult) => {
              setAction(null)
              reload()
              // An action that made a record (201 with its row) shows it.
              const id = (result.body as Row | null)?.[resource.idField]
              if (result.status === 201 && typeof id === 'number') open(id)
            }}
          />
        )}
      </Stack>
    </Page>
  )
}
