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
import { toInput, toWire, type FormValues } from '../../record/values'
import { CommandLayer } from '../../shell/CommandBar'
import { ConfirmDialog } from '../../shell/ConfirmDialog'
import { ErrorAlert } from '../../shell/ErrorAlert'
import { SaveDot } from '../../shell/SaveDot'
import { runsQueryKey, scheduleQueryKey, schedulesQueryKey } from './queryKeys'
import { RunDialog, RunList } from './RunList'
import {
  createBody,
  isShown,
  patchBody,
  previewBody,
  screenFields,
  toForm,
  withJobDefaults,
  type FieldMap
} from './scheduleForm'
import { useUserNames } from './useUserNames'

/** How many next runs the preview shows. */
const PREVIEW_COUNT = 5

/** Where the card puts its fields; one the server adds later goes after them. */
const FORM_LAYOUT = [
  ['name', 'jobKey', 'description', 'scope', 'isEnabled'],
  ['scheduleType', 'cronExpression', 'interval', 'timeZone', '', 'startAt', 'endAt'],
  [
    'misfirePolicy',
    'misfireThresholdSeconds',
    'timeoutSeconds',
    'maxRetries',
    'retryBackoffSeconds'
  ]
]
const INFO_LAYOUT = [
  'nextRunAt',
  'lastRunAt',
  'lastStatus',
  'retryAttempt',
  'runningOn',
  'createdAt',
  'createdBy',
  'updatedAt',
  'updatedBy'
]
/** Shown otherwise than as a field: the warning above the card. */
const NOT_LISTED = ['jobRegistered']
/** Read-only fields shown only with a value (a retry, a run going on now). */
const WHEN_SET = ['retryAttempt', 'runningOn']

/** Split the screen's schedule fields: what a form may write, and what is only shown. */
function splitFields(all: FieldMap): { form: FieldMap; info: FieldMap } {
  const form: FieldMap = {}
  const info: FieldMap = {}
  for (const f of Object.values(all)) {
    if (f.writable.create || f.writable.update) form[f.name] = f
    else info[f.name] = f
  }
  return { form, info }
}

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
  const all = screenFields(screen, 'schedule')
  const { form: fields, info } = splitFields(all)
  const runFields = screenFields(screen, 'runNow')

  /** The schedule as the server last answered; null until a new one is created. */
  const [stored, setStored] = useState(initial)
  const [values, setValues] = useState<FormValues>(() => toForm(fields, initial))
  /** The "run now" body as typed (parameters for that run only). */
  const [runValues, setRunValues] = useState<FormValues>(() => toForm(runFields, null))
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
  // What this user may do: the fields' `writable` for a new one, the row's _meta.can after.
  const can = stored?._meta?.can ?? {}
  const canEdit = isNew ? Object.values(fields).some((f) => f.writable.create) : can.update === true
  const canRun = !isNew && can.run === true
  const canDelete = !isNew && can.delete === true
  const canHistory = !isNew && can.history === true
  const locked = stored?._meta?.locked ?? []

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
        for (const name of Object.keys(body)) {
          const f = fields[name]
          if (f && JSON.stringify(toWire(f, v[name])) === JSON.stringify(body[name])) {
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

  const input = (name: string): React.JSX.Element | null => {
    const f = fields[name]
    // Not offered to this user (or by this server), or hidden by another field's value.
    if (!f || !isShown(f, values)) return null
    const readOnly =
      !canEdit || (isNew ? !f.writable.create : !f.writable.update || locked.includes(f.name))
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
      const body = createBody(runFields, runValues)
      const queued = await runNow(
        screen.path,
        stored!.id,
        Object.keys(body).length > 0 ? body : undefined
      )
      setRunValues(toForm(runFields, null))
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

  const placed = new Set([...FORM_LAYOUT.flat(), 'parameters'])
  const rest = Object.keys(fields).filter((name) => !placed.has(name))
  const card = (
    <SimpleGrid cols={{ base: 1, md: 3 }} spacing="lg">
      <Stack gap="xs" style={{ gridColumn: 'span 2' }}>
        {[...FORM_LAYOUT, rest].map((names, i) => (
          <SimpleGrid key={i} cols={2} spacing="sm" verticalSpacing="xs" mt={i ? 'xs' : 0}>
            {/* "": an empty cell, so the next field starts a row. */}
            {names.map((name, j) => (name === '' ? <div key={`gap${j}`} /> : input(name)))}
          </SimpleGrid>
        ))}
        {input('parameters')}
      </Stack>
      <Stack gap="sm">
        <NextRuns screen={screen} preview={preview} />
        {stored && <Info schedule={stored} fields={info} />}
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
              {canHistory && <Tabs.Tab value="history">{t('history')}</Tabs.Tab>}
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
            {canHistory && (
              <Tabs.Panel value="history" pt="sm">
                <HistoryList
                  queryKey={['scheduler', screen.path, 'history', stored.id, stored.version]}
                  fetchPage={(page) => scheduleHistory(screen.path, stored.id, page)}
                  fields={Object.values(all)}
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
            {canDelete && (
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
        <Stack gap="xs">
          <Text size="sm">{tx.runNowConfirm}</Text>
          {/* What a run may be given besides the schedule's own (its parameters, for this run). */}
          {Object.values(runFields).map((f) => (
            <div key={f.name} data-run-field={f.name}>
              <FieldInput
                field={f}
                value={runValues[f.name]}
                onChange={(v) => setRunValues((r) => ({ ...r, [f.name]: v }))}
              />
            </div>
          ))}
        </Stack>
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
function Info({ schedule, fields }: { schedule: Schedule; fields: FieldMap }): React.JSX.Element {
  const users = useUserNames([schedule.createdBy, schedule.updatedBy])
  const row = schedule as unknown as Record<string, unknown>
  const placed = new Set([...INFO_LAYOUT, ...NOT_LISTED])
  const names = [...INFO_LAYOUT, ...Object.keys(fields).filter((n) => !placed.has(n))]
  return (
    <Stack gap="xs">
      {names.map((name) => {
        const f = fields[name]
        if (!f) return null
        const value = row[name]
        if (WHEN_SET.includes(name) && !value) return null
        if (name === 'lastStatus') {
          return (
            <div key={name} data-field={name}>
              <Text size="xs" fw={500}>
                {f.label}
              </Text>
              <Text size="xs" c={schedule.lastFailed ? 'red' : undefined}>
                {f.values?.find((v) => v.value === value)?.label ?? String(value ?? '')}
              </Text>
            </div>
          )
        }
        // User ids: shown by user no. (the scheduler sends no _refs).
        const user = name === 'createdBy' || name === 'updatedBy'
        return (
          <FieldInput
            key={name}
            field={user ? { ...f, type: 'string' } : f}
            value={user ? users(value as Id | null) : toInput(f, value)}
            onChange={() => {}}
            readOnly
          />
        )
      })}
    </Stack>
  )
}
