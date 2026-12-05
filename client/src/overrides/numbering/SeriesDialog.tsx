import {
  Alert,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text
} from '@mantine/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ApiError } from '../../api/client'
import {
  createSeries,
  getSeries,
  listCounters,
  seriesHistory,
  setNextNumber,
  updateSeries
} from '../../api/numbering'
import type { Id, MetaScreen } from '../../api/types'
import type { DocumentType, NumberCounter, NumberSeries } from '../../api/screenTypes'
import { FieldInput } from '../../fields/FieldInput'
import { formatValue } from '../../platform/format'
import { useLanguage } from '../../platform/meta'
import { useIsTopModal } from '../../platform/modalStack'
import { useAutosave } from '../../platform/useAutosave'
import { useText } from '../../platform/useText'
import { HistoryList } from '../../record/HistoryTab'
import { toInput, toWire, type FormValues } from '../../record/values'
import { CommandLayer } from '../../shell/CommandBar'
import { ErrorAlert } from '../../shell/ErrorAlert'
import { SaveDot } from '../../shell/SaveDot'
import {
  createBody,
  fieldErrors,
  isShown,
  patchBody,
  screenFields,
  splitFields,
  toForm,
  type FieldMap
} from '../screenForm'
import { useUserNames } from '../useUserNames'
import { countersKey, seriesKey, seriesListKey } from './queryKeys'
import { paramsText, withTypeDefaults } from './seriesForm'

/** Where the card puts its fields; one the server adds later goes after them. */
const FORM_LAYOUT = ['documentType', 'code', 'description', 'pattern', 'mode', 'startValue']
const INFO_LAYOUT = ['used', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy']
/** Shown otherwise than as a field: the warning above the card. */
const NOT_LISTED = ['typeRegistered']

/**
 * A series' card (or a new one's, with `id` null): its fields, its counters
 * with "set the next number", its history. Changes save by themselves; a new
 * series is created with Save, the server saying what is missing.
 */
export function SeriesDialog({
  screen,
  id,
  documentTypes,
  onCreated,
  onClose
}: {
  screen: MetaScreen
  id: Id | null
  documentTypes: DocumentType[]
  onCreated: (id: Id) => void
  onClose: () => void
}): React.JSX.Element {
  const series = useQuery({
    queryKey: seriesKey(screen.path, id ?? 0),
    queryFn: () => getSeries(screen.path, id!),
    enabled: id !== null,
    staleTime: 0
  })
  const loading = id !== null && !series.data
  // In the modal stack only while its own (loading) modal shows: the card is a modal of its own.
  const top = useIsTopModal(loading)
  if (loading) {
    return (
      <Modal opened onClose={onClose} title={screen.label} centered size="xl" closeOnEscape={top}>
        <CommandLayer actions={[]} level="modal" />
        {series.isError ? (
          <ErrorAlert error={series.error} onRetry={() => void series.refetch()} />
        ) : (
          <Center py="xl">
            <Loader />
          </Center>
        )}
      </Modal>
    )
  }
  return (
    <SeriesCard
      key={id ?? 'new'}
      screen={screen}
      stored={series.data ?? null}
      documentTypes={documentTypes}
      onCreated={onCreated}
      onClose={onClose}
    />
  )
}

function SeriesCard({
  screen,
  stored: initial,
  documentTypes,
  onCreated,
  onClose
}: {
  screen: MetaScreen
  stored: NumberSeries | null
  documentTypes: DocumentType[]
  onCreated: (id: Id) => void
  onClose: () => void
}): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const queryClient = useQueryClient()
  const tx = screen.texts
  const all = screenFields(screen, 'series')
  const { form: fields, info } = splitFields(all)

  /** The series as the server last answered; null until a new one is created. */
  const [stored, setStored] = useState(initial)
  const [values, setValues] = useState<FormValues>(() => toForm(fields, initial))
  const [createError, setCreateError] = useState<unknown>(null)
  const [creating, setCreating] = useState(false)
  /** A Select or a box changed: saved at once, not on leaving the field. */
  const [picked, setPicked] = useState(0)

  const isNew = stored === null
  // What this user may do: the fields' `writable` for a new one, the row's _meta after.
  const can = stored?._meta?.can ?? {}
  const canEdit = isNew ? Object.values(fields).some((f) => f.writable.create) : can.update === true
  const locked = stored?._meta?.locked ?? []

  const changed = (): void => {
    void queryClient.invalidateQueries({ queryKey: seriesListKey(screen.path) })
  }

  const pending = !isNew && canEdit ? patchBody(fields, stored, values) : null
  const autosave = useAutosave<Record<string, unknown>>(
    pending,
    async (body) => {
      const now = await updateSeries(screen.path, stored!.id, body)
      setStored(now)
      queryClient.setQueryData(seriesKey(screen.path, now.id), now)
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

  const set = (name: string, value: unknown, pick: boolean): void => {
    setValues((v) => {
      const next = { ...v, [name]: value }
      return isNew && name === 'documentType'
        ? withTypeDefaults(
            next,
            documentTypes.find((d) => d.key === value)
          )
        : next
    })
    if (pick) setPicked((n) => n + 1)
  }

  const input = (name: string): React.JSX.Element | null => {
    const f = fields[name]
    if (!f || !isShown(f, values)) return null
    const readOnly =
      !canEdit || (isNew ? !f.writable.create : !f.writable.update || locked.includes(f.name))
    return (
      <div key={name} data-field={name}>
        <FieldInput
          field={f}
          value={values[name]}
          onChange={(v) => set(name, v, f.type === 'enum' || f.type === 'boolean')}
          readOnly={readOnly}
          error={byField.get(name)?.message}
        />
      </div>
    )
  }

  async function create(): Promise<void> {
    setCreating(true)
    setCreateError(null)
    try {
      const row = await createSeries(screen.path, createBody(fields, values))
      queryClient.setQueryData(seriesKey(screen.path, row.id), row)
      changed()
      onCreated(row.id)
    } catch (e) {
      setCreateError(e)
    } finally {
      setCreating(false)
    }
  }

  /** Back to the series as the server has it now (after a refusal or a conflict). */
  async function reload(): Promise<void> {
    const now = await getSeries(screen.path, stored!.id)
    setStored(now)
    queryClient.setQueryData(seriesKey(screen.path, now.id), now)
    setValues(toForm(fields, now))
    autosave.clearError()
  }

  /** A counter moved: the series may be used now (its _meta.locked with it). */
  async function refreshStored(): Promise<void> {
    const now = await getSeries(screen.path, stored!.id)
    setStored(now)
    queryClient.setQueryData(seriesKey(screen.path, now.id), now)
    changed()
  }

  const requestClose = async (): Promise<void> => {
    if (isNew || (await autosave.flush())) onClose()
  }

  const placed = new Set([...FORM_LAYOUT, 'isDefault', 'isEnabled'])
  const rest = Object.keys(fields).filter((name) => !placed.has(name))
  const card = (
    <SimpleGrid cols={{ base: 1, md: 3 }} spacing="lg">
      <Stack gap="xs" style={{ gridColumn: 'span 2' }}>
        <SimpleGrid cols={2} spacing="sm" verticalSpacing="xs">
          {[...FORM_LAYOUT, ...rest].map(input)}
        </SimpleGrid>
        <Group gap="lg" mt={4}>
          {input('isDefault')}
          {input('isEnabled')}
        </Group>
        {canEdit && locked.length > 0 && (
          <Text size="xs" c="dimmed" data-frozen>
            {tx.frozenWhenUsed}
          </Text>
        )}
      </Stack>
      {stored && <Info series={stored} fields={info} />}
    </SimpleGrid>
  )

  return (
    <Modal
      opened
      onClose={() => void requestClose()}
      title={
        <Group gap="xs" wrap="nowrap">
          <Text fw={600}>{stored ? `${screen.label} - ${stored.code}` : screen.label}</Text>
          <SaveDot
            state={autosave.saving || creating ? 'saving' : isNew || pending ? 'unsaved' : 'saved'}
          />
        </Group>
      }
      centered
      size={1000}
      closeOnEscape={top}
    >
      <CommandLayer actions={[]} level="modal" />
      <Stack gap="sm" data-series={stored?.id ?? 'new'}>
        {stored && !stored.typeRegistered && (
          <Alert color="yellow" p="xs">
            {tx.typeNotRegistered}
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
        {isNew ? (
          card
        ) : (
          <Tabs defaultValue="card" keepMounted={false}>
            <Tabs.List>
              <Tabs.Tab value="card">{t('details')}</Tabs.Tab>
              <Tabs.Tab value="counters">{tx.counters}</Tabs.Tab>
              {can.history === true && <Tabs.Tab value="history">{t('history')}</Tabs.Tab>}
            </Tabs.List>
            <Tabs.Panel value="card" pt="sm" onBlurCapture={() => void autosave.flush()}>
              {card}
            </Tabs.Panel>
            <Tabs.Panel value="counters" pt="sm">
              <Counters
                screen={screen}
                series={stored}
                parameters={documentTypes.find((d) => d.key === stored.documentType)?.parameters}
                canSet={can.setNext === true}
                onMoved={() => void refreshStored()}
              />
            </Tabs.Panel>
            {can.history === true && (
              <Tabs.Panel value="history" pt="sm">
                <HistoryList
                  queryKey={['numbering', screen.path, 'history', stored.id, stored.version]}
                  fetchPage={(page) => seriesHistory(screen.path, stored.id, page)}
                  fields={Object.values(all)}
                />
              </Tabs.Panel>
            )}
          </Tabs>
        )}

        <Group justify="flex-end" gap="xs">
          {isNew ? (
            <>
              <Button variant="default" onClick={onClose}>
                {t('cancel')}
              </Button>
              {canEdit && (
                <Button onClick={() => void create()} loading={creating}>
                  {t('save')}
                </Button>
              )}
            </>
          ) : (
            <>
              {autosave.error != null && !autosave.saving && (
                <Button variant="default" onClick={() => void reload()}>
                  {t('discardChanges')}
                </Button>
              )}
              <Button variant="default" onClick={() => void requestClose()}>
                {t('close')}
              </Button>
            </>
          )}
        </Group>
      </Stack>
    </Modal>
  )
}

/** What the server keeps about a series: in use or not, who made and changed it. */
function Info({ series, fields }: { series: NumberSeries; fields: FieldMap }): React.JSX.Element {
  const users = useUserNames([series.createdBy, series.updatedBy])
  const row = series as unknown as Record<string, unknown>
  const placed = new Set([...INFO_LAYOUT, ...NOT_LISTED])
  const names = [...INFO_LAYOUT, ...Object.keys(fields).filter((n) => !placed.has(n))]
  return (
    <Stack gap="xs">
      {names.map((name) => {
        const f = fields[name]
        if (!f) return null
        const value = row[name]
        // User ids: shown by user no. (no _refs); null is the server's own (left empty).
        const user = name === 'createdBy' || name === 'updatedBy'
        return (
          <FieldInput
            key={name}
            field={user ? { ...f, type: 'string' } : f}
            value={user ? (value == null ? '' : users(value as Id)) : toInput(f, value)}
            onChange={() => {}}
            readOnly
          />
        )
      })}
    </Stack>
  )
}

/** A series' counters, one per combination of parameter values, and "set the next number". */
function Counters({
  screen,
  series,
  parameters,
  canSet,
  onMoved
}: {
  screen: MetaScreen
  series: NumberSeries
  /** The values its document type takes (none: one counter, no parameters to give). */
  parameters: string[] | undefined
  canSet: boolean
  onMoved: () => void
}): React.JSX.Element {
  const language = useLanguage()
  const tx = screen.texts
  const fields = Object.values(screenFields(screen, 'counter'))
  const counters = useQuery({
    queryKey: countersKey(screen.path, series.id),
    queryFn: () => listCounters(screen.path, series.id),
    staleTime: 0
  })
  /** The counter being set (its values filled in), or "new" for one not there yet. */
  const [setting, setSetting] = useState<NumberCounter | 'new' | null>(null)

  const cell = (f: (typeof fields)[number], c: NumberCounter): string => {
    const v = (c as unknown as Record<string, unknown>)[f.name]
    if (f.name === 'params') return paramsText(c.params)
    return formatValue(f, v, undefined, language)
  }

  if (counters.isError) {
    return <ErrorAlert error={counters.error} onRetry={() => void counters.refetch()} />
  }
  if (!counters.data) {
    return (
      <Center py="lg">
        <Loader size="sm" />
      </Center>
    )
  }
  // A pattern without parameters has one counter at most: its scope is "".
  const shown = fields.filter(
    (f) => !(f.name === 'scope' || f.name === 'params') || counters.data.some((c) => c.scope !== '')
  )
  return (
    <Stack gap="xs">
      {counters.data.length === 0 ? (
        <Text size="xs" c="dimmed">
          {tx.noCounters}
        </Text>
      ) : (
        <Table striped highlightOnHover={canSet} data-counters>
          <Table.Thead>
            <Table.Tr>
              {shown.map((f) => (
                <Table.Th key={f.name} ta={f.type === 'integer' ? 'right' : undefined}>
                  {f.label}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {counters.data.map((c) => (
              <Table.Tr
                key={c.scope}
                data-counter={c.scope}
                tabIndex={canSet ? 0 : undefined}
                style={canSet ? { cursor: 'pointer' } : undefined}
                onClick={canSet ? () => setSetting(c) : undefined}
                onKeyDown={(e) => {
                  if (canSet && e.key === 'Enter') setSetting(c)
                }}
              >
                {shown.map((f) => (
                  <Table.Td
                    key={f.name}
                    ta={f.type === 'integer' ? 'right' : undefined}
                    ff={f.name === 'next' ? 'monospace' : undefined}
                  >
                    {cell(f, c)}
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      {canSet && (
        <Group>
          <Button variant="default" size="xs" onClick={() => setSetting('new')}>
            {tx.setNext}
          </Button>
        </Group>
      )}
      {setting && (
        <SetNextDialog
          screen={screen}
          series={series}
          parameters={parameters}
          counter={setting === 'new' ? null : setting}
          onClose={() => setSetting(null)}
          onDone={() => {
            setSetting(null)
            void counters.refetch()
            onMoved()
          }}
        />
      )}
    </Stack>
  )
}

/**
 * "Set the next number" (to continue an old system's numbering): the screen's
 * "setNext" fields, filled from the counter picked. The server refuses a lower
 * number (COUNTER_CANNOT_DECREASE).
 */
function SetNextDialog({
  screen,
  series,
  parameters,
  counter,
  onClose,
  onDone
}: {
  screen: MetaScreen
  series: NumberSeries
  parameters: string[] | undefined
  counter: NumberCounter | null
  onClose: () => void
  onDone: () => void
}): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const fields = screenFields(screen, 'setNext')
  // A type without parameters has nothing to put in `params` (left out, as its one counter).
  if (parameters?.length === 0) delete fields.params
  const [values, setValues] = useState<FormValues>(() =>
    toForm(fields, counter ? { params: counter.params, nextNumber: counter.nextNumber } : null)
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const byField = fieldErrors(error)

  async function submit(): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      await setNextNumber(screen.path, series.id, createBody(fields, values))
      onDone()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      opened
      onClose={onClose}
      title={`${screen.texts.setNext} - ${series.code}`}
      centered
      size="md"
      closeOnEscape={top}
    >
      <CommandLayer actions={[]} level="modal" />
      <Stack gap="sm" data-set-next>
        {error != null &&
          (byField.size === 0 || [...byField.keys()].some((k) => !(k in fields))) && (
            <ErrorAlert error={error} />
          )}
        {Object.values(fields).map((f) => (
          <div key={f.name} data-field={f.name}>
            <FieldInput
              field={f}
              value={values[f.name]}
              onChange={(v) => setValues((x) => ({ ...x, [f.name]: v }))}
              error={byField.get(f.name)?.message}
            />
          </div>
        ))}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            {screen.texts.setNext}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
