import { Text, Title } from '@mantine/core'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import { useNavigate } from '@tanstack/react-router'
import { useMemo } from 'react'
import { queryList } from '../api/query'
import type { Id, LayoutCollection, Row } from '../api/types'
import { copyCellOf } from '../grid/clipboard'
import { DataGrid } from '../grid/DataGrid'
import { openFallbackOf } from '../grid/openFallback'
import { useRecordStack } from './recordStackContext'
import { alignOf, formatValue } from '../platform/format'
import { useLanguage, useResource } from '../platform/meta'
import { useText } from '../platform/useText'
import { ErrorAlert } from '../shell/ErrorAlert'

const LIMIT = 100
/**
 * The rows before the first answer: one array, not a new `[]` per render. A new one
 * makes TanStack Table recompute its rows and queue a page-index reset in a microtask,
 * whose setState renders again with another new `[]`: a loop that never yields, so the
 * answer that would end it never comes in, and the window freezes.
 */
const NO_ROWS: Row[] = []

/**
 * A collection whose rows are another resource: QUERY that resource where the
 * collection's field equals this record's id. Read-only here; a row opens on its own.
 */
export function ChildList({
  collection: c,
  parentId,
  parent
}: {
  collection: LayoutCollection
  parentId: Id
  /** The record these rows belong to: the currency of an "order.currencyId" amount. */
  parent?: Row
}): React.JSX.Element | null {
  const t = useText()
  const language = useLanguage()
  const navigate = useNavigate()
  const stack = useRecordStack()
  const source = c.source!
  const child = useResource(source.resource)

  const list = useQuery({
    queryKey: ['list', source.resource, 'child', source.field, parentId],
    queryFn: () =>
      queryList(child!, {
        where: { field: source.field, op: 'equals', value: parentId },
        sort: child!.defaultSort,
        page: { limit: LIMIT }
      }),
    enabled: !!child,
    placeholderData: keepPreviousData
  })

  const columns = useMemo<ColumnDef<Row>[]>(
    () =>
      c.columns.map((f) => ({
        id: f.name,
        accessorFn: (row) => row[f.name],
        header: f.label,
        enableSorting: false,
        meta: {
          align: alignOf(f.type),
          copy: (row: Row) => copyCellOf(f, row[f.name], row, language, parent)
        },
        cell: ({ row }) => formatValue(f, row.original[f.name], row.original, language, parent)
      })),
    [c.columns, language, parent]
  )

  // TanStack Table returns a mutable instance the React Compiler can't memoize.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: list.data?.data ?? NO_ROWS,
    columns,
    getRowId: (row, index) => String(row[child?.idField ?? 'id'] ?? index),
    getCoreRowModel: getCoreRowModel()
  })

  if (!child) return null
  return (
    <div data-collection={c.name}>
      <Title order={5} mb={4}>
        {c.label}
      </Title>
      {list.isError && <ErrorAlert error={list.error} onRetry={() => list.refetch()} />}
      <DataGrid
        table={table}
        loading={list.isFetching}
        emptyText={t('noRows')}
        maxRows={8}
        openFallback={(r) => openFallbackOf(r.original[child.idField])}
        // Over this record, as any record opens from another: the stack stays (a
        // category's product over the category, over the product it came from).
        onRowOpen={(r) =>
          stack
            ? stack.open(child.key, Number(r.id))
            : void navigate({
                to: '/r/$resourceKey/$recordId',
                params: { resourceKey: child.key, recordId: r.id }
              })
        }
      />
      {list.data?.page.hasMore && (
        <Text size="xs" c="dimmed" mt={4}>
          {t('moreRows', { n: LIMIT })}
        </Text>
      )}
    </div>
  )
}
