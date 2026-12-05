import {
  Button,
  Center,
  Code,
  Group,
  Loader,
  Modal,
  ScrollArea,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text
} from '@mantine/core'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { getRun, listRuns } from '../../api/scheduler'
import type { Id, MetaScreen } from '../../api/types'
import type { ScheduleRun } from '../../api/screenTypes'
import { FieldInput } from '../../fields/FieldInput'
import { formatInstant, formatValue } from '../../platform/format'
import { toInput } from '../../record/values'
import { useLanguage } from '../../platform/meta'
import { useIsTopModal } from '../../platform/modalStack'
import { useText } from '../../platform/useText'
import { CommandLayer } from '../../shell/CommandBar'
import { ErrorAlert } from '../../shell/ErrorAlert'
import { runsQueryKey } from './queryKeys'
import { screenFields, valueLabel } from '../screenForm'
import { useUserNames } from '../useUserNames'

const PAGE = 50
/** How often a run still going is asked again. */
const POLL_MS = 1000

/** A status as the screen labels it, red when the server says it ended badly. */
export function StatusText({
  screen,
  status,
  failed
}: {
  screen: MetaScreen
  status: string | null
  failed: boolean
}): React.JSX.Element {
  return (
    <Text span size="xs" c={failed ? 'red' : undefined}>
      {valueLabel(screen.values.status, status)}
    </Text>
  )
}

/**
 * The run history, newest first: every schedule's (the screen's tab, with a
 * schedule filter) or one schedule's (its card). `scheduleNames` names a run's
 * schedule; a deleted one's runs show their job instead.
 */
export function RunList({
  screen,
  scheduleId,
  scheduleNames,
  onOpen
}: {
  screen: MetaScreen
  scheduleId?: Id
  scheduleNames: Map<Id, string>
  onOpen: (run: ScheduleRun) => void
}): React.JSX.Element {
  const t = useText()
  const language = useLanguage()
  const tx = screen.texts
  const [pickedSchedule, setPickedSchedule] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const filter = {
    scheduleId: scheduleId ?? (pickedSchedule ? Number(pickedSchedule) : undefined),
    status: status ?? undefined
  }
  const runs = useInfiniteQuery({
    queryKey: [...runsQueryKey(screen.path), filter],
    queryFn: ({ pageParam }) => listRuns(screen.path, filter, { limit: PAGE, offset: pageParam }),
    initialPageParam: 0,
    // No hasMore: a full page may have more.
    getNextPageParam: (last) =>
      last.data.length >= last.page.limit ? last.page.offset + last.page.limit : undefined,
    staleTime: 0,
    // Runs still going are followed until they end.
    refetchInterval: (q) =>
      q.state.data?.pages.some((p) => p.data.some((r) => !r.isFinished)) ? POLL_MS * 2 : false
  })
  const rows = runs.data?.pages.flatMap((p) => p.data) ?? []
  const scheduleOf = (r: ScheduleRun): string =>
    scheduleNames.get(r.scheduleId) ?? valueLabel(screen.values.job, r.jobKey)

  return (
    <Stack gap="xs">
      <Group gap="xs">
        {scheduleId === undefined && (
          <Select
            size="xs"
            w={240}
            aria-label={tx.name}
            placeholder={tx.name}
            data={[...scheduleNames].map(([id, name]) => ({ value: String(id), label: name }))}
            value={pickedSchedule}
            onChange={setPickedSchedule}
            searchable
            clearable
          />
        )}
        <Select
          size="xs"
          w={180}
          aria-label={tx.status}
          placeholder={tx.status}
          data={screen.values.status ?? []}
          value={status}
          onChange={setStatus}
          clearable
        />
      </Group>
      {runs.isError ? (
        <ErrorAlert error={runs.error} onRetry={() => void runs.refetch()} />
      ) : !runs.data ? (
        <Center py="lg">
          <Loader size="sm" />
        </Center>
      ) : (
        <Table striped highlightOnHover data-runs>
          <Table.Thead>
            <Table.Tr>
              {scheduleId === undefined && <Table.Th>{tx.name}</Table.Th>}
              <Table.Th>{tx.trigger}</Table.Th>
              <Table.Th>{tx.status}</Table.Th>
              <Table.Th>{tx.startedAt}</Table.Th>
              <Table.Th ta="right">{tx.durationMs}</Table.Th>
              <Table.Th>{tx.resultSummary}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((r) => (
              <Table.Tr
                key={r.id}
                data-run={r.id}
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => onOpen(r)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onOpen(r)
                }}
              >
                {scheduleId === undefined && <Table.Td>{scheduleOf(r)}</Table.Td>}
                <Table.Td>{valueLabel(screen.values.trigger, r.trigger)}</Table.Td>
                <Table.Td>
                  <StatusText screen={screen} status={r.status} failed={r.isFailure} />
                </Table.Td>
                <Table.Td>{r.startedAt ? formatInstant(r.startedAt, language) : ''}</Table.Td>
                <Table.Td ta="right">
                  {r.durationMs === null
                    ? ''
                    : formatValue({ type: 'integer' }, r.durationMs, undefined, language)}
                </Table.Td>
                <Table.Td
                  c={r.errorMessage ? 'red' : undefined}
                  title={r.errorMessage ?? r.resultSummary ?? undefined}
                  style={{
                    maxWidth: 360,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {r.errorMessage ?? r.resultSummary ?? ''}
                </Table.Td>
              </Table.Tr>
            ))}
            {rows.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={6}>
                  <Text size="xs" c="dimmed">
                    {t('noRows')}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      )}
      {runs.hasNextPage && (
        <Button
          variant="default"
          size="xs"
          onClick={() => void runs.fetchNextPage()}
          loading={runs.isFetchingNextPage}
        >
          {t('loadMore')}
        </Button>
      )}
    </Stack>
  )
}

/** Long texts, below the grid of short values; the stack trace last, as code. */
const LONG = ['parametersOverride', 'resultSummary', 'errorMessage']
/** Said otherwise: the dialog's title names the schedule. */
const NOT_LISTED = ['scheduleId', 'scope', 'jobKey', 'errorDetail']

/**
 * One run: when, how it ended, its result or error (the stack trace to
 * `system` holders), every field the screen's "run" group lists.
 */
export function RunDialog({
  screen,
  run: first,
  scheduleName,
  onClose
}: {
  screen: MetaScreen
  run: ScheduleRun
  scheduleName: string
  onClose: () => void
}): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const fields = screenFields(screen, 'run')
  // Asked again while it is still going, so the card follows it to its end.
  const current = useQuery({
    queryKey: ['scheduler', screen.path, 'run', first.id],
    queryFn: () => getRun(screen.path, first.id),
    initialData: first,
    refetchInterval: (q) => (q.state.data && !q.state.data.isFinished ? POLL_MS : false)
  })
  const run = current.data
  const users = useUserNames([run.requestedBy])
  const row = run as unknown as Record<string, unknown>
  const short = Object.values(fields).filter(
    (f) => !LONG.includes(f.name) && !NOT_LISTED.includes(f.name)
  )
  const long = LONG.map((name) => fields[name]).filter((f) => f && row[f.name] != null)
  const detail = fields.errorDetail && run.errorDetail ? fields.errorDetail : null
  return (
    <Modal
      opened
      onClose={onClose}
      title={`${scheduleName} - ${valueLabel(screen.values.status, run.status)}`}
      centered
      size="lg"
      closeOnEscape={top}
    >
      <CommandLayer actions={[]} level="modal" />
      <Stack gap="sm" data-run-dialog={run.id}>
        {current.isError && <ErrorAlert error={current.error} />}
        <SimpleGrid cols={2} spacing="sm" verticalSpacing="xs">
          {short.map((f) =>
            // A user id: shown by user no. (the scheduler sends no _refs).
            f.name === 'requestedBy' ? (
              run.requestedBy !== null && (
                <FieldInput
                  key={f.name}
                  field={{ ...f, type: 'string' }}
                  value={users(run.requestedBy)}
                  onChange={() => {}}
                  readOnly
                />
              )
            ) : (
              <FieldInput
                key={f.name}
                field={f}
                value={toInput(f, row[f.name])}
                onChange={() => {}}
                readOnly
              />
            )
          )}
        </SimpleGrid>
        {long.map((f) => (
          <FieldInput
            key={f.name}
            field={f.name === 'parametersOverride' ? f : { ...f, format: 'multiline' }}
            value={toInput(f, row[f.name])}
            onChange={() => {}}
            readOnly
            error={f.name === 'errorMessage' && run.isFailure ? true : undefined}
          />
        ))}
        {detail && (
          <div>
            <Text size="xs" fw={500} mb={2}>
              {detail.label}
            </Text>
            <ScrollArea.Autosize mah={240}>
              <Code block fz={11}>
                {run.errorDetail}
              </Code>
            </ScrollArea.Autosize>
          </div>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('close')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
