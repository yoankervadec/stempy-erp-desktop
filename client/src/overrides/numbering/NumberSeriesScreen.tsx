import {
  Button,
  Center,
  Group,
  Loader,
  Select,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput
} from '@mantine/core'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { listDocumentTypes, listSeries } from '../../api/numbering'
import type { Id, MetaScreen, ScreenField } from '../../api/types'
import type { NumberSeries } from '../../api/screenTypes'
import { formatValue } from '../../platform/format'
import { screenPageId } from '../../platform/menu'
import { useLanguage } from '../../platform/meta'
import { useText } from '../../platform/useText'
import { ErrorAlert } from '../../shell/ErrorAlert'
import { Page } from '../../shell/Page'
import { screenFields, valueLabel } from '../screenForm'
import { seriesListKey } from './queryKeys'
import { SeriesDialog } from './SeriesDialog'

const PAGE = 200

/** The list's columns, among the screen's series fields. */
const COLUMNS = [
  'documentType',
  'code',
  'description',
  'pattern',
  'mode',
  'isDefault',
  'isEnabled',
  'used'
]

type Tab = 'series' | 'documentTypes'

/**
 * Document numbering (screen "numberSeries", API_GUIDE section 8): the
 * company's number series, and the document types this server numbers. Every
 * word is the screen's (`texts`, `fields`, `values`); a row's `_meta` says
 * what may be done with it.
 */
export function NumberSeriesScreen({ screen }: { screen: MetaScreen }): React.JSX.Element {
  const t = useText()
  const language = useLanguage()
  const queryClient = useQueryClient()
  const tx = screen.texts
  const fields = screenFields(screen, 'series')
  const typeFields = screenFields(screen, 'documentType')
  const [tab, setTab] = useState<Tab>('series')
  const [search, setSearch] = useState('')
  const [documentType, setDocumentType] = useState<string | null>(null)
  /** The series open in its card: an id, or "new". */
  const [open, setOpen] = useState<Id | 'new' | null>(null)

  const filter = { documentType: documentType ?? undefined }
  const series = useInfiniteQuery({
    queryKey: [...seriesListKey(screen.path), filter],
    queryFn: ({ pageParam }) => listSeries(screen.path, filter, { limit: PAGE, offset: pageParam }),
    initialPageParam: 0,
    // No hasMore: a full page may have more.
    getNextPageParam: (last) =>
      last.data.length >= last.page.limit ? last.page.offset + last.page.limit : undefined,
    staleTime: 0
  })
  const documentTypes = useQuery({
    queryKey: ['numbering', screen.path, 'document-types'],
    queryFn: () => listDocumentTypes(screen.path),
    staleTime: 5 * 60_000
  })

  const rows = series.data?.pages.flatMap((p) => p.data) ?? []
  const needle = search.trim().toLowerCase()
  const columns = COLUMNS.map((name) => fields[name]).filter((f): f is ScreenField => !!f)
  const cell = (f: ScreenField, s: NumberSeries): string =>
    formatValue(f, (s as unknown as Record<string, unknown>)[f.name], undefined, language)
  const shown = rows.filter(
    (s) =>
      !needle ||
      columns.some((f) =>
        f.type === 'string' || f.type === 'enum' ? cell(f, s).toLowerCase().includes(needle) : false
      )
  )
  // A new series needs some field this user may write on create.
  const canCreate = Object.values(fields).some((f) => f.writable.create)

  return (
    <Page
      title={screen.label}
      favourite={screenPageId(screen.key)}
      actions={[
        canCreate
          ? [{ key: 'new', label: t('new'), hotkey: 'mod+n', onClick: () => setOpen('new') }]
          : [],
        [
          {
            key: 'refresh',
            label: t('refresh'),
            hotkey: 'f5',
            onClick: () =>
              void queryClient.invalidateQueries({ queryKey: ['numbering', screen.path] })
          }
        ]
      ]}
      tools={
        tab === 'series' ? (
          <Group gap="xs">
            {fields.documentType && (
              <Select
                size="xs"
                w={200}
                aria-label={fields.documentType.label}
                placeholder={fields.documentType.label}
                data={fields.documentType.values ?? []}
                value={documentType}
                onChange={setDocumentType}
                clearable
              />
            )}
            <TextInput
              size="xs"
              placeholder={t('search')}
              aria-label={t('search')}
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
              w={200}
            />
          </Group>
        ) : undefined
      }
    >
      <Tabs value={tab} onChange={(v) => v && setTab(v as Tab)} keepMounted={false}>
        <Tabs.List mb="sm">
          <Tabs.Tab value="series">{tx.seriesList}</Tabs.Tab>
          <Tabs.Tab value="documentTypes">{tx.documentTypes}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="series">
          {series.isError ? (
            <ErrorAlert error={series.error} onRetry={() => void series.refetch()} />
          ) : !series.data ? (
            <Center py="xl">
              <Loader />
            </Center>
          ) : (
            <Stack gap="xs">
              <Table striped highlightOnHover data-series-list>
                <Table.Thead>
                  <Table.Tr>
                    {columns.map((f) => (
                      <Table.Th key={f.name}>{f.label}</Table.Th>
                    ))}
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {shown.map((s) => (
                    <Table.Tr
                      key={s.id}
                      data-series-row={s.code}
                      tabIndex={0}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setOpen(s.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setOpen(s.id)
                      }}
                    >
                      {columns.map((f) => (
                        <Table.Td
                          key={f.name}
                          ff={f.name === 'pattern' ? 'monospace' : undefined}
                          c={f.name === 'documentType' && !s.typeRegistered ? 'dimmed' : undefined}
                        >
                          {cell(f, s)}
                        </Table.Td>
                      ))}
                    </Table.Tr>
                  ))}
                  {shown.length === 0 && (
                    <Table.Tr>
                      <Table.Td colSpan={columns.length}>
                        <Text size="xs" c="dimmed">
                          {needle ? t('nothingMatches') : t('noRows')}
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  )}
                </Table.Tbody>
              </Table>
              {series.hasNextPage && (
                <Button
                  variant="default"
                  size="xs"
                  onClick={() => void series.fetchNextPage()}
                  loading={series.isFetchingNextPage}
                >
                  {t('loadMore')}
                </Button>
              )}
            </Stack>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="documentTypes">
          {documentTypes.isError ? (
            <ErrorAlert error={documentTypes.error} onRetry={() => void documentTypes.refetch()} />
          ) : !documentTypes.data ? (
            <Center py="xl">
              <Loader />
            </Center>
          ) : (
            <Table striped data-document-types>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{typeFields.key?.label}</Table.Th>
                  <Table.Th>{typeFields.defaultSeries?.label}</Table.Th>
                  <Table.Th>{typeFields.gaplessRequired?.label}</Table.Th>
                  <Table.Th>{typeFields.parameters?.label}</Table.Th>
                  <Table.Th>{typeFields.description?.label}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {documentTypes.data.map((d) => (
                  <Table.Tr key={d.key} data-document-type={d.key}>
                    <Table.Td>
                      {valueLabel(screen.values.documentType, d.key)}
                      <Text size="xs" c="dimmed" ff="monospace">
                        {d.key}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {d.defaultSeries && (
                        <>
                          <Text span size="xs" ff="monospace">
                            {d.defaultSeries.pattern}
                          </Text>
                          <Text size="xs" c="dimmed">
                            {`${d.defaultSeries.code} - ${valueLabel(screen.values.mode, d.defaultSeries.mode)}`}
                          </Text>
                        </>
                      )}
                    </Table.Td>
                    <Table.Td>{d.gaplessRequired ? t('yes') : t('no')}</Table.Td>
                    <Table.Td>
                      {d.parameters.map((p) => valueLabel(screen.values.parameter, p)).join(', ')}
                    </Table.Td>
                    {/* English only (API_GUIDE section 8): the name in the first column is translated. */}
                    <Table.Td c="dimmed">{d.description}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </Tabs.Panel>
      </Tabs>

      {open !== null && (
        <SeriesDialog
          key={open}
          screen={screen}
          id={open === 'new' ? null : open}
          documentTypes={documentTypes.data ?? []}
          onCreated={(id) => setOpen(id)}
          onClose={() => setOpen(null)}
        />
      )}
    </Page>
  )
}
