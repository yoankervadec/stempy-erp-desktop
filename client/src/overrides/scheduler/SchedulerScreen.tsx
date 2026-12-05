import { Button, Center, Code, Loader, Stack, Table, Tabs, Text, TextInput } from '@mantine/core'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { listJobTypes, listSchedules } from '../../api/scheduler'
import type { Id, MetaScreen } from '../../api/types'
import type { ScheduleRun } from '../../api/screenTypes'
import { formatInstant, formatValue } from '../../platform/format'
import { screenPageId } from '../../platform/menu'
import { useLanguage } from '../../platform/meta'
import { useText } from '../../platform/useText'
import { ErrorAlert } from '../../shell/ErrorAlert'
import { Page } from '../../shell/Page'
import { runsQueryKey, schedulesQueryKey } from './queryKeys'
import { RunDialog, RunList, StatusText } from './RunList'
import { ScheduleDialog } from './ScheduleDialog'
import { screenFields, valueLabel } from '../screenForm'
import { timing } from './scheduleForm'

const PAGE = 200

type Tab = 'schedules' | 'runs' | 'jobTypes'

/**
 * The scheduler (screen "schedule", API_GUIDE section 7): the schedules, every
 * run, and the jobs this server can run. Every word is the screen's (`texts`),
 * every code is labelled by its `values`; `can` says what to offer (manage,
 * run, system for install-wide schedules, history).
 */
export function SchedulerScreen({ screen }: { screen: MetaScreen }): React.JSX.Element {
  const t = useText()
  const language = useLanguage()
  const queryClient = useQueryClient()
  const tx = screen.texts
  const [tab, setTab] = useState<Tab>('schedules')
  const [search, setSearch] = useState('')
  /** The schedule open in its card: an id, or "new". */
  const [open, setOpen] = useState<Id | 'new' | null>(null)
  const [openRun, setOpenRun] = useState<ScheduleRun | null>(null)

  const schedules = useInfiniteQuery({
    queryKey: schedulesQueryKey(screen.path),
    queryFn: ({ pageParam }) => listSchedules(screen.path, { limit: PAGE, offset: pageParam }),
    initialPageParam: 0,
    // No hasMore: a full page may have more.
    getNextPageParam: (last) =>
      last.data.length >= last.page.limit ? last.page.offset + last.page.limit : undefined,
    staleTime: 0
  })
  const jobTypes = useQuery({
    queryKey: ['scheduler', screen.path, 'job-types'],
    queryFn: () => listJobTypes(screen.path),
    staleTime: 5 * 60_000
  })

  const rows = schedules.data?.pages.flatMap((p) => p.data) ?? []
  const names = new Map(rows.map((s) => [s.id, s.name]))
  const jobName = (key: string): string => valueLabel(screen.values.job, key)
  const needle = search.trim().toLowerCase()
  const shown = rows.filter(
    (s) =>
      !needle ||
      s.name.toLowerCase().includes(needle) ||
      jobName(s.jobKey).toLowerCase().includes(needle)
  )
  const fields = screenFields(screen, 'schedule')
  // A new schedule needs some field this user may write on create.
  const canCreate = Object.values(fields).some((f) => f.writable.create)

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['scheduler', screen.path] })
  }

  return (
    <Page
      title={screen.label}
      favourite={screenPageId(screen.key)}
      actions={[
        canCreate
          ? [{ key: 'new', label: t('new'), hotkey: 'mod+n', onClick: () => setOpen('new') }]
          : [],
        [{ key: 'refresh', label: t('refresh'), hotkey: 'f5', onClick: refresh }]
      ]}
      tools={
        tab === 'schedules' ? (
          <TextInput
            size="xs"
            placeholder={t('search')}
            aria-label={t('search')}
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
            w={220}
          />
        ) : undefined
      }
    >
      <Tabs value={tab} onChange={(v) => v && setTab(v as Tab)} keepMounted={false}>
        <Tabs.List mb="sm">
          <Tabs.Tab value="schedules">{tx.schedules}</Tabs.Tab>
          <Tabs.Tab value="runs">{tx.runs}</Tabs.Tab>
          <Tabs.Tab value="jobTypes">{tx.jobTypes}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="schedules">
          {schedules.isError ? (
            <ErrorAlert error={schedules.error} onRetry={() => void schedules.refetch()} />
          ) : !schedules.data ? (
            <Center py="xl">
              <Loader />
            </Center>
          ) : (
            <Stack gap="xs">
              <Table striped highlightOnHover data-schedules>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{tx.name}</Table.Th>
                    <Table.Th>{tx.jobKey}</Table.Th>
                    <Table.Th>{tx.scope}</Table.Th>
                    <Table.Th>{tx.scheduleType}</Table.Th>
                    <Table.Th>{tx.isEnabled}</Table.Th>
                    <Table.Th>{tx.nextRunAt}</Table.Th>
                    <Table.Th>{tx.lastRunAt}</Table.Th>
                    <Table.Th>{tx.lastStatus}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {shown.map((s) => (
                    <Table.Tr
                      key={s.id}
                      data-schedule-row={s.id}
                      tabIndex={0}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setOpen(s.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setOpen(s.id)
                      }}
                    >
                      <Table.Td>{s.name}</Table.Td>
                      <Table.Td c={s.jobRegistered ? undefined : 'dimmed'}>
                        {jobName(s.jobKey)}
                      </Table.Td>
                      <Table.Td>{valueLabel(screen.values.scope, s.scope)}</Table.Td>
                      <Table.Td
                        title={
                          fields.scheduleType
                            ? formatValue(fields.scheduleType, s.scheduleType, undefined, language)
                            : undefined
                        }
                      >
                        <Text span size="xs" ff="monospace">
                          {timing(fields, s)}
                        </Text>
                      </Table.Td>
                      <Table.Td>{s.isEnabled ? t('yes') : t('no')}</Table.Td>
                      <Table.Td>{s.nextRunAt ? formatInstant(s.nextRunAt, language) : ''}</Table.Td>
                      <Table.Td>{s.lastRunAt ? formatInstant(s.lastRunAt, language) : ''}</Table.Td>
                      <Table.Td>
                        <StatusText screen={screen} status={s.lastStatus} failed={s.lastFailed} />
                      </Table.Td>
                    </Table.Tr>
                  ))}
                  {shown.length === 0 && (
                    <Table.Tr>
                      <Table.Td colSpan={8}>
                        <Text size="xs" c="dimmed">
                          {needle ? t('nothingMatches') : t('noRows')}
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  )}
                </Table.Tbody>
              </Table>
              {schedules.hasNextPage && (
                <Button
                  variant="default"
                  size="xs"
                  onClick={() => void schedules.fetchNextPage()}
                  loading={schedules.isFetchingNextPage}
                >
                  {t('loadMore')}
                </Button>
              )}
            </Stack>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="runs">
          <RunList screen={screen} scheduleNames={names} onOpen={setOpenRun} />
        </Tabs.Panel>

        <Tabs.Panel value="jobTypes">
          {jobTypes.isError ? (
            <ErrorAlert error={jobTypes.error} onRetry={() => void jobTypes.refetch()} />
          ) : !jobTypes.data ? (
            <Center py="xl">
              <Loader />
            </Center>
          ) : (
            <Table striped data-job-types>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{tx.jobKey}</Table.Th>
                  <Table.Th>{tx.scope}</Table.Th>
                  <Table.Th>{tx.defaultSchedule}</Table.Th>
                  <Table.Th ta="right">{tx.timeoutSeconds}</Table.Th>
                  <Table.Th>{tx.permission}</Table.Th>
                  <Table.Th>{tx.description}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {jobTypes.data.map((j) => (
                  <Table.Tr key={j.key} data-job={j.key}>
                    <Table.Td>
                      {jobName(j.key)}
                      <Text size="xs" c="dimmed" ff="monospace">
                        {j.key}
                      </Text>
                    </Table.Td>
                    <Table.Td>{valueLabel(screen.values.jobScope, j.scope)}</Table.Td>
                    <Table.Td>
                      {j.defaultSchedule && (
                        <Text span size="xs" ff="monospace">
                          {j.defaultSchedule.expression} ({j.defaultSchedule.timeZone})
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td ta="right">{j.timeoutSeconds ?? ''}</Table.Td>
                    <Table.Td>{j.permission && <Code>{j.permission}</Code>}</Table.Td>
                    {/* English only (API_GUIDE section 7): the name above is the translated one. */}
                    <Table.Td c="dimmed">{j.description}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </Tabs.Panel>
      </Tabs>

      {open !== null && (
        <ScheduleDialog
          key={open}
          screen={screen}
          id={open === 'new' ? null : open}
          jobTypes={jobTypes.data ?? []}
          scheduleNames={names}
          onCreated={(id) => setOpen(id)}
          onClose={() => {
            setOpen(null)
            void queryClient.invalidateQueries({ queryKey: runsQueryKey(screen.path) })
          }}
        />
      )}
      {openRun && (
        <RunDialog
          screen={screen}
          run={openRun}
          scheduleName={names.get(openRun.scheduleId) ?? jobName(openRun.jobKey)}
          onClose={() => setOpenRun(null)}
        />
      )}
    </Page>
  )
}
