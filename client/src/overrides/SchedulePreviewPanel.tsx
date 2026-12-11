import { Center, Group, Loader, Stack, Table, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { callJson } from '../api/client'
import type { Id, Instant } from '../api/types'
import { formatInstant } from '../platform/format'
import { locale } from '../platform/i18n'
import { useLanguage } from '../platform/meta'
import { ErrorAlert } from '../shell/ErrorAlert'
import type { RecordPanelProps } from './registry'

/** How many fire times the tab shows. */
const COUNT = 10

/** GET {path}/{id}/preview: the next fire times, each also in the schedule's zone. */
interface SchedulePreview {
  timeZone: string
  times: { at: Instant; local: string }[]
}

/**
 * A schedule's next runs (the `preview` tab of `schedule`, install-wide ones included):
 * each fire time in the user's time zone (`at`) and in the schedule's own
 * (`local`, where a cron is evaluated). Of the stored schedule: it is read
 * again whenever the record's version moves. The words are the tab's.
 */
export function SchedulePreviewPanel({
  resource,
  tab,
  record
}: RecordPanelProps): React.JSX.Element {
  const language = useLanguage()
  const id = record[resource.idField] as Id
  const version = resource.versionField ? record[resource.versionField] : null
  const texts = tab.texts

  const preview = useQuery({
    queryKey: ['schedule-preview', resource.key, id, version],
    queryFn: () =>
      callJson<SchedulePreview>({
        method: 'GET',
        path: `${resource.path}/${id}/preview`,
        query: { count: COUNT }
      }),
    staleTime: 0
  })

  if (preview.isError) {
    return <ErrorAlert error={preview.error} onRetry={() => void preview.refetch()} />
  }
  const data = preview.data
  if (!data) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    )
  }
  const inZone = new Intl.DateTimeFormat(locale(language), {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: data.timeZone
  })
  return (
    <Stack gap="xs" data-schedule-preview>
      <Group gap={6}>
        <Text size="sm" fw={700}>
          {texts.nextRuns}
        </Text>
        {preview.isFetching && <Loader size={10} />}
      </Group>
      {data.times.length === 0 ? (
        <Text size="sm" c="dimmed">
          {texts.none}
        </Text>
      ) : (
        <Table striped withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{texts.at}</Table.Th>
              <Table.Th>{`${texts.local} (${data.timeZone})`}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.times.map((time) => (
              <Table.Tr key={time.at}>
                <Table.Td>{formatInstant(time.at, language)}</Table.Td>
                <Table.Td>{inZone.format(new Date(time.at))}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  )
}
