import {
  Alert,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  SimpleGrid,
  Stack,
  Tabs,
  Text
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ApiError } from '../../api/client'
import {
  createSchedule,
  deleteSchedule,
  getSchedule,
  previewDraft,
  previewSchedule,
  runNow,
  scheduleHistory,
  updateSchedule
} from '../../api/scheduler'
import type { FieldError, Id, JobType, MetaScreen, Schedule, ScheduleRun } from '../../api/types'
import { FieldInput } from '../../fields/FieldInput'
import { TimeZoneInput } from '../../fields/TimeZoneInput'
import { locale } from '../../platform/i18n'
import { useLanguage } from '../../platform/meta'
import { useIsTopModal } from '../../platform/modalStack'
import { useAutosave } from '../../platform/useAutosave'
import { useText } from '../../platform/useText'
import { HistoryList } from '../../record/HistoryTab'
import { toInput, type FormValues } from '../../record/values'
import { CommandLayer } from '../../shell/CommandBar'
import { ConfirmDialog } from '../../shell/ConfirmDialog'
import { ErrorAlert } from '../../shell/ErrorAlert'
import { SaveDot } from '../../shell/SaveDot'
import { runsQueryKey, scheduleQueryKey, schedulesQueryKey } from './queryKeys'
import { RunDialog, RunList, StatusText } from './RunList'
import {
  allowedOn,
  createBody,
  patchBody,
  previewBody,
  scheduleFields,
  scheduleInfoFields,
  toForm,
  wireValues,
  withJobDefaults,
  type FieldMap
} from './scheduleForm'
import { useUserNames } from './useUserNames'

/** How many next runs the preview shows. */
const PREVIEW_COUNT = 5

/** The field problems of a refused call, by field name. */
function fieldErrors(error: unknown): Map<string, FieldError> {
  const errors = error instanceof ApiError ? (error.problem.errors ?? []) : []
  return new Map(errors.map((e) => [e.field, e]))
}

/**
 * A schedule's card (or a new one's, with `id` null): its fields, the next runs
 * as typed, Run now, and its runs and history. Changes save by themselves, like
 * every record; a new schedule is created with Save, the server saying what is
 * missing.
 */
export function ScheduleDialog({
  screen,
  id,
  jobTypes,
  scheduleNames,
  onCreated,
  onClose
}: {
  screen: MetaScreen
  id: Id | null
  jobTypes: JobType[]
  scheduleNames: Map<Id, string>
  onCreated: (id: Id) => void
  onClose: () => void
}): React.JSX.Element {
  const schedule = useQuery({
    queryKey: scheduleQueryKey(screen.path, id ?? 0),
    queryFn: () => getSchedule(screen.path, id!),
    enabled: id !== null,
    staleTime: 0
  })
  const loading = id !== null && !schedule.data
  // In the modal stack only while its own (loading) modal shows: the card is a modal of its own.
  const top = useIsTopModal(loading)
  if (loading) {
    return (
      <Modal opened onClose={onClose} title={screen.label} centered size="xl" closeOnEscape={top}>
        <CommandLayer actions={[]} level="modal" />
        {schedule.isError ? (
          <ErrorAlert error={schedule.error} onRetry={() => void schedule.refetch()} />
        ) : (
          <Center py="xl">
            <Loader />
          </Center>
        )}
      </Modal>
    )
  }
  return (
    <ScheduleCard
      // A new schedule's card is made again for the created one.
      key={id ?? 'new'}
      screen={screen}
      stored={schedule.data ?? null}
      jobTypes={jobTypes}
      scheduleNames={scheduleNames}
      onCreated={onCreated}
      onClose={onClose}
    />
  )
}

function ScheduleCard({
  screen,
  stored: initial,
  jobTypes,
  scheduleNames,
  onCreated,
  onClose
}: {
  screen: MetaScreen
  stored: Schedule | null
  jobTypes: JobType[]
  scheduleNames: Map<Id, string>
  onCreated: (id: Id) => void
  onClose: () => void
}): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const queryClient = useQueryClient()
  const tx = screen.texts
  const fields = scheduleFields(screen)
  const info = scheduleInfoFields(screen)

  /** The schedule as the server last answered; null until a new one is created. */
  const [stored, setStored] = useState(initial)
  const [values, setValues] = useState<FormValues>(() => {
    const v = toForm(fields, initial)
    // Without `manage`, a new schedule can only be install-wide.
    if (!initial && screen.can.manage !== true && screen.can.system === true) v.scope = 'SYSTEM'
    return v
  })
  const [createError, setCreateError] = useState<unknown>(null)
  const [creating, setCreating] = useState(false)
  const [asking, setAsking] = useState<'run' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<unknown>(null)
  const [run, setRun] = useState<ScheduleRun | null>(null)
  const [openRun, setOpenRun] = useState<ScheduleRun | null>(null)
  /** A Select or a box changed: saved at once, not on leaving the field. */
  const [picked, setPicked] = useState(0)

  const isNew = stored === null
  const scope = isNew ? ((values.scope as string | null) ?? 'COMPANY') : stored.scope
  const canEdit = isNew
    ? screen.can.manage === true || screen.can.system === true
    : allowedOn(screen, scope, 'manage')
  const canRun = !isNew && allowedOn(screen, scope, 'run')

  const changed = (): void => {
    queryClient.invalidateQueries({ queryKey: schedulesQueryKey(screen.path) })
    queryClient.invalidateQueries({ queryKey: runsQueryKey(screen.path) })
  }

  const pending = !isNew && canEdit ? patchBody(fields, stored, values) : null
  const autosave = useAutosave<Record<string, unknown>>(
    pending,
    async (body) => {
      const now = await updateSchedule(screen.path, stored!.id, body)
      setStored(now)
      queryClient.setQueryData(scheduleQueryKey(screen.path, now.id), now)
      // What was sent is stored now; what changed again while saving stays as typed.
      setValues((v) => {
        const next = { ...v }
        const fresh = toForm(fields, now)
        const typed = wireValues(fields, v)
        for (const name of Object.keys(body)) {
          if (name in fields && JSON.stringify(typed[name]) === JSON.stringify(body[name])) {
            next[name] = fresh[name]
          }
        }
        return next
      })
      changed()
    },
    // Text saves on leaving its field (or after a long pause), a pick at once.
    3000
  )
  useEffect(() => {
    if (picked > 0) void autosave.flush()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked])

  const error = isNew ? createError : autosave.error
  const byField = fieldErrors(error)
  const unplaced = error != null && [...byField.keys()].some((f) => !(f in fields))
  const showAlert = error != null && (byField.size === 0 || unplaced)

  // The next runs, as typed (POST: needs manage or system), or as stored.
  const draft = canEdit ? previewBody(fields, values, PREVIEW_COUNT) : null
  const [debouncedDraft] = useDebouncedValue(draft, 400)
  const preview = useQuery({
    queryKey: ['scheduler', screen.path, 'preview', debouncedDraft ?? stored?.id],
    queryFn: () =>
      debouncedDraft
        ? previewDraft(screen.path, debouncedDraft)
        : previewSchedule(screen.path, stored!.id, PREVIEW_COUNT),
    enabled: canEdit ? debouncedDraft !== null : !isNew,
    retry: false,
    placeholderData: (previous) => previous
  })
  const previewErrors = fieldErrors(preview.error)

  const set = (name: string, value: unknown, pick: boolean): void => {
    setValues((v) => {
      const next = { ...v, [name]: value }
      return isNew && name === 'jobKey'
        ? withJobDefaults(
            next,
            jobTypes.find((j) => j.key === value)
          )
        : next
    })
    if (pick) setPicked((n) => n + 1)
  }

  const input = (name: string, opts: { readOnly?: boolean } = {}): React.JSX.Element => {
    const f = fields[name]
    const readOnly = !canEdit || opts.readOnly === true || (!isNew && !f.writable.update)
    const props = {
      field: f,
      value: values[name],
      onChange: (v: unknown) => set(name, v, f.type === 'enum' || f.type === 'boolean'),
      readOnly,
      error: (byField.get(name) ?? previewErrors.get(name))?.message
    }
    return (
      <div key={name} data-field={name}>
        {name === 'timeZone' ? <TimeZoneInput {...props} /> : <FieldInput {...props} />}
      </div>
    )
  }

  async function create(): Promise<void> {
    setCreating(true)
    setCreateError(null)
    try {
      const row = await createSchedule(screen.path, createBody(fields, values))
      queryClient.setQueryData(scheduleQueryKey(screen.path, row.id), row)
      changed()
      onCreated(row.id)
    } catch (e) {
      setCreateError(e)
    } finally {
      setCreating(false)
    }
  }

  async function startRun(): Promise<void> {
    setBusy(true)
    setActionError(null)
    try {
      // What is typed is what runs.
      if (!(await autosave.flush())) return
      const queued = await runNow(screen.path, stored!.id)
      setRun(queued)
      changed()
    } catch (e) {
      setActionError(e)
    } finally {
      setBusy(false)
      setAsking(null)
    }
  }

  async function remove(): Promise<void> {
    setBusy(true)
    setActionError(null)
    try {
      await deleteSchedule(screen.path, stored!.id, stored!.version)
      changed()
      onClose()
    } catch (e) {
      setActionError(e)
      setAsking(null)
    } finally {
      setBusy(false)
    }
  }

  /** Back to the schedule as the server has it now (after a refusal or a conflict). */
  async function reload(): Promise<void> {
    const now = await queryClient.fetchQuery({
      queryKey: scheduleQueryKey(screen.path, stored!.id),
      queryFn: () => getSchedule(screen.path, stored!.id),
      staleTime: 0
    })
    setStored(now)
    setValues(toForm(fields, now))
    autosave.clearError()
  }

  /** The schedule's next and last runs moved (a run ended): what is typed stays. */
  async function refreshStored(): Promise<void> {
    const now = await getSchedule(screen.path, stored!.id)
    setStored(now)
    queryClient.setQueryData(scheduleQueryKey(screen.path, now.id), now)
  }

  /** Closing saves what is left first; a refused save keeps the card open, with its error. */
  const requestClose = async (): Promise<void> => {
    if (isNew || (await autosave.flush())) onClose()
  }

  const type = values.scheduleType as string | null
  const card = (
    <SimpleGrid cols={{ base: 1, md: 3 }} spacing="lg">
      <Stack gap="xs" style={{ gridColumn: 'span 2' }}>
        <SimpleGrid cols={2} spacing="sm" verticalSpacing="xs">
          {input('name')}
          {input('jobKey')}
          {input('description')}
          {screen.can.system === true ? input('scope', { readOnly: !isNew }) : <div />}
          {input('isEnabled')}
        </SimpleGrid>
        <SimpleGrid cols={2} spacing="sm" verticalSpacing="xs" mt="xs">
          {input('scheduleType')}
          {type === 'INTERVAL' ? (
            input('interval')
          ) : type === 'CRON' ? (
            input('cronExpression')
          ) : (
            <div />
          )}
          {input('timeZone')}
          <div />
          {input('startAt')}
          {input('endAt')}
        </SimpleGrid>
        <SimpleGrid cols={2} spacing="sm" verticalSpacing="xs" mt="xs">
          {input('misfirePolicy')}
          {input('misfireThresholdSeconds')}
          {input('timeoutSeconds')}
          {input('maxRetries')}
          {input('retryBackoffSeconds')}
        </SimpleGrid>
        <div data-field="parameters">
          <FieldInput
            field={fields.parameters}
            value={values.parameters}
            onChange={(v) => set('parameters', v, false)}
            readOnly={!canEdit}
            error={byField.get('parameters')?.message}
          />
        </div>
      </Stack>
      <Stack gap="sm">
        <NextRuns screen={screen} preview={preview} />
        {stored && <Info screen={screen} schedule={stored} fields={info} />}
      </Stack>
    </SimpleGrid>
  )

  return (
    <Modal
      opened
      onClose={() => void requestClose()}
      title={
        <Group gap="xs" wrap="nowrap">
          <Text fw={600}>{stored ? `${screen.label} - ${stored.name}` : screen.label}</Text>
          <SaveDot
            state={autosave.saving || creating ? 'saving' : isNew || pending ? 'unsaved' : 'saved'}
          />
        </Group>
      }
      centered
      size={1100}
      closeOnEscape={top}
    >
      <CommandLayer actions={[]} level="modal" />
      <Stack gap="sm" data-schedule={stored?.id ?? 'new'}>
        {stored && !stored.jobRegistered && (
          <Alert color="yellow" p="xs">
            {tx.jobNotRegistered}
          </Alert>
        )}
        {showAlert && (
          <ErrorAlert
            error={error}
            alternative={
              !isNew && error instanceof ApiError && error.code === 'VERSION_CONFLICT'
                ? { label: t('reload'), onClick: () => void reload() }
                : null
            }
          />
        )}
        {actionError != null && (
          <ErrorAlert error={actionError} onClose={() => setActionError(null)} />
        )}
        {isNew ? (
          card
        ) : (
          <Tabs defaultValue="card" keepMounted={false}>
            <Tabs.List>
              <Tabs.Tab value="card">{t('details')}</Tabs.Tab>
              <Tabs.Tab value="runs">{tx.runs}</Tabs.Tab>
              {screen.can.history === true && <Tabs.Tab value="history">{t('history')}</Tabs.Tab>}
            </Tabs.List>
            <Tabs.Panel value="card" pt="sm" onBlurCapture={() => void autosave.flush()}>
              {card}
            </Tabs.Panel>
            <Tabs.Panel value="runs" pt="sm">
              <RunList
                screen={screen}
                scheduleId={stored.id}
                scheduleNames={scheduleNames}
                onOpen={setOpenRun}
              />
            </Tabs.Panel>
            {screen.can.history === true && (
              <Tabs.Panel value="history" pt="sm">
                <HistoryList
                  queryKey={['scheduler', screen.path, 'history', stored.id, stored.version]}
                  fetchPage={(page) => scheduleHistory(screen.path, stored.id, page)}
                  fields={[...Object.values(fields), ...Object.values(info)]}
                />
              </Tabs.Panel>
            )}
          </Tabs>
        )}

        <Group justify="space-between" gap="xs">
          <Group gap="xs">
            {canRun && (
              <Button variant="default" onClick={() => setAsking('run')} disabled={busy}>
                {tx.runNow}
              </Button>
            )}
            {!isNew && canEdit && (
              <Button
                variant="default"
                color="red"
                onClick={() => setAsking('delete')}
                disabled={busy}
              >
                {t('delete')}
              </Button>
            )}
          </Group>
          {isNew ? (
            <Group gap="xs">
              <Button variant="default" onClick={onClose}>
                {t('cancel')}
              </Button>
              {canEdit && (
                <Button onClick={() => void create()} loading={creating}>
                  {t('save')}
                </Button>
              )}
            </Group>
          ) : (
            <Group gap="xs">
              {autosave.error != null && !autosave.saving && (
                <Button variant="default" onClick={() => void reload()}>
                  {t('discardChanges')}
                </Button>
              )}
              <Button variant="default" onClick={() => void requestClose()}>
                {t('close')}
              </Button>
            </Group>
          )}
        </Group>
      </Stack>

      <ConfirmDialog
        opened={asking === 'run'}
        title={tx.runNow}
        confirmLabel={tx.runNow}
        loading={busy}
        onConfirm={() => void startRun()}
        onCancel={() => setAsking(null)}
      >
        {tx.runNowConfirm}
      </ConfirmDialog>
      <ConfirmDialog
        opened={asking === 'delete'}
        title={t('deleteTitle')}
        confirmLabel={t('delete')}
        danger
        loading={busy}
        onConfirm={() => void remove()}
        onCancel={() => setAsking(null)}
      >
        {t('deleteBody')}
      </ConfirmDialog>
      {(run ?? openRun) && stored && (
        <RunDialog
          screen={screen}
          run={(run ?? openRun)!}
          scheduleName={stored.name}
          onClose={() => {
            setRun(null)
            setOpenRun(null)
            void refreshStored()
            changed()
          }}
        />
      )}
    </Modal>
  )
}

/** The next fire times, in the schedule's time zone (a cron is evaluated in it). */
function NextRuns({
  screen,
  preview
}: {
  screen: MetaScreen
  preview: { data?: { timeZone: string; times: { at: string }[] }; isFetching: boolean }
}): React.JSX.Element {
  const language = useLanguage()
  const t = useText()
  const data = preview.data
  const format = data
    ? new Intl.DateTimeFormat(locale(language), {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: data.timeZone
      })
    : null
  return (
    <div data-next-runs>
      <Group gap={6} mb={4}>
        <Text size="xs" fw={700}>
          {screen.texts.nextRuns}
        </Text>
        {preview.isFetching && <Loader size={10} />}
      </Group>
      {!data || data.times.length === 0 ? (
        <Text size="xs" c="dimmed">
          {t('emptyValue')}
        </Text>
      ) : (
        <Stack gap={2}>
          {data.times.map((time) => (
            <Text key={time.at} size="xs">
              {format!.format(new Date(time.at))}
            </Text>
          ))}
          <Text size="xs" c="dimmed">
            {data.timeZone}
          </Text>
        </Stack>
      )}
    </div>
  )
}

/** What the server keeps about a schedule: its next and last runs, who made and changed it. */
function Info({
  screen,
  schedule,
  fields
}: {
  screen: MetaScreen
  schedule: Schedule
  fields: FieldMap
}): React.JSX.Element {
  const users = useUserNames([schedule.createdBy, schedule.updatedBy])
  const row = schedule as unknown as Record<string, unknown>
  const shown = (name: string): React.JSX.Element => (
    <FieldInput
      key={name}
      field={fields[name]}
      value={toInput(fields[name], row[name])}
      onChange={() => {}}
      readOnly
    />
  )
  const by = (name: 'createdBy' | 'updatedBy'): React.JSX.Element => (
    <FieldInput
      key={name}
      field={{ ...fields.runningOn, name, label: screen.texts[name] ?? name }}
      value={users(schedule[name])}
      onChange={() => {}}
      readOnly
    />
  )
  return (
    <Stack gap="xs">
      {shown('nextRunAt')}
      {shown('lastRunAt')}
      <div data-field="lastStatus">
        <Text size="xs" fw={500}>
          {fields.lastStatus.label}
        </Text>
        <StatusText screen={screen} status={schedule.lastStatus} />
      </div>
      {schedule.retryAttempt > 0 && shown('retryAttempt')}
      {schedule.runningOn && shown('runningOn')}
      {shown('createdAt')}
      {by('createdBy')}
      {shown('updatedAt')}
      {by('updatedBy')}
    </Stack>
  )
}
