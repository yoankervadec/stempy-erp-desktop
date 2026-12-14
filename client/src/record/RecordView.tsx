import { Alert, Badge, Button, Center, Group, Loader, Stack, Tabs, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { ActionDialog, type ActionResult } from '../actions/ActionDialog'
import { PrintDialog } from './PrintDialog'
import { useNavigateAction } from './useNavigate'
import { ApiError } from '../api/client'
import {
  calculateRecord,
  createRecord,
  deleteRecord,
  getNewRecord,
  getRecord,
  recordQueryKey,
  updateRecord
} from '../api/records'
import type {
  CalculateResponse,
  FieldError,
  Id,
  MetaAction,
  MetaField,
  MetaResource,
  Row
} from '../api/types'
import { isNewRecordMeta } from '../api/types'
import { FieldInput } from '../fields/FieldInput'
import { formatValue } from '../platform/format'
import { DELETE_HOTKEY } from '../platform/hotkeys'
import { overrides } from '../overrides/registry'
import { useLanguage } from '../platform/meta'
import { useHiddenNotices } from '../platform/notices'
import { EDITABLE_INPUT } from '../platform/focus'
import { useReportSaveState } from '../platform/saveStatus'
import { NotificationBar, type Notice } from '../shell/NotificationBar'
import { useText } from '../platform/useText'
import { ConfirmDialog } from '../shell/ConfirmDialog'
import type { ActionGroups, PageAction } from '../shell/Page'
import { ErrorAlert } from '../shell/ErrorAlert'
import { ChildList } from './ChildList'
import { CollectionGrid } from './CollectionGrid'
import { ErrorBoundary } from '../shell/ErrorBoundary'
import { HistoryTab } from './HistoryTab'
import { RecordSection } from './RecordSection'
import { FactBoxPane } from './FactBoxPane'
import { hasFactBoxes } from './factboxes'
import classes from './RecordView.module.css'
import {
  isSectionState,
  NO_SECTION_STATE,
  sectionParts,
  sectionStateKey,
  toggled
} from './sections'
import { usePreference } from '../platform/preferences'
import {
  canEditCollection,
  canEditField,
  createBody,
  inlineCollections,
  isNew,
  isShown,
  patchBody,
  isEmptyLine,
  placeErrors,
  sectionFields,
  toFormValues,
  toWire,
  type FormLine,
  type FormValues
} from './values'

export interface RecordViewProps {
  resource: MetaResource
  /** null: a new record (from GET /new). */
  id: Id | null
  /** Show another stored record of this resource here (after a create, a reversal). */
  onOpen: (id: Id) => void
  /** Leave: close the modal, or go back to the list. */
  onClose: () => void
  /** Told when the form has unsaved changes, so closing can ask first. */
  onDirtyChange?: (dirty: boolean) => void
  /**
   * Set to the record's save: closing saves first, and asks only when that fails.
   * Answers whether nothing is left unsaved.
   */
  saveRef?: MutableRefObject<(() => Promise<boolean>) | null>
  /** Where the actions go: the modal's footer or the page's header. */
  renderFrame: (parts: {
    title: string
    badge?: ReactNode
    actions: ActionGroups
    body: ReactNode
    /** The notifications bar: kept in view (the modal's header), not in the scrolling body. */
    notices?: ReactNode
    /** The record is still being read: a modal waits to show until it is in. */
    loading?: boolean
  }) => React.JSX.Element
}

/** Loads the record (or the blank one), then hands it to the editor. */
export function RecordView(props: RecordViewProps): React.JSX.Element {
  const { resource, id } = props
  // The field the user was in: kept across the editor's remount after a create.
  const focusMemoryRef = useRef<string | null>(null)
  const record = useQuery({
    queryKey: recordQueryKey(resource, id),
    queryFn: () => (id == null ? getNewRecord(resource) : getRecord(resource, id)),
    // A blank record is asked for each time: its defaults may depend on the day.
    gcTime: id == null ? 0 : undefined,
    // Read again on each opening, unless just read for it (a step to the next record,
    // a link's route): not twice in a row.
    staleTime: id == null ? 0 : 1_000
  })
  if (record.isError) {
    return props.renderFrame({
      title: resource.labelOne,
      actions: [],
      body: <ErrorAlert error={record.error} onRetry={() => record.refetch()} />
    })
  }
  if (!record.data) {
    return props.renderFrame({
      title: resource.labelOne,
      actions: [],
      loading: true,
      body: (
        <Center py="xl">
          <Loader />
        </Center>
      )
    })
  }
  return (
    <RecordEditor
      key={`${resource.key}:${id ?? 'new'}`}
      {...props}
      loaded={record.data}
      focusMemoryRef={focusMemoryRef}
    />
  )
}

function recordTitle(resource: MetaResource, row: Row, language: 'fr' | 'en'): string {
  const f = resource.fields.find((x) => x.name === resource.title)
  const v = row[resource.title]
  if (v === null || v === undefined || v === '') return ''
  return f ? formatValue(f, v, row, language) : String(v)
}

function RecordEditor({
  resource,
  id,
  loaded,
  onOpen,
  onClose,
  onDirtyChange,
  saveRef,
  renderFrame,
  focusMemoryRef
}: RecordViewProps & {
  loaded: Row
  focusMemoryRef: MutableRefObject<string | null>
}): React.JSX.Element {
  const t = useText()
  const language = useLanguage()
  const queryClient = useQueryClient()

  /** The record the form started from: as last read, saved, or reloaded. */
  const [base, setBaseState] = useState<Row>(loaded)
  // The base as last set, ahead of the render it brings: a save that runs right after
  // another one (save's loop) must send the version the first one got back.
  const baseRef = useRef(base)
  const setBase = (row: Row): void => {
    baseRef.current = row
    setBaseState(row)
  }
  const form = useForm<FormValues>({ defaultValues: toFormValues(resource, loaded) })
  const values = useWatch({ control: form.control }) as FormValues
  const creating = isNew(base)

  const [generalErrors, setGeneralErrors] = useState<FieldError[]>([])
  /** Notices closed while the record is open. */
  const [dismissed, setDismissed] = useState<string[]>([])
  const { hidden: hiddenNotices, hide: hideNotice } = useHiddenNotices()
  const [error, setError] = useState<unknown>(null)
  const [conflict, setConflict] = useState<Row | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [action, setAction] = useState<{ action: MetaAction; confirm: string | null } | null>(null)
  const [printing, setPrinting] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [tab, setTab] = useState<string | null>('details')

  const headerFields = sectionFields(resource)
  // Sections collapsed and showing more: the user's, per resource.
  const [sections, setSections] = usePreference(
    sectionStateKey(resource.key),
    NO_SECTION_STATE,
    isSectionState
  )
  const inline = inlineCollections(resource)
  const editableHeader = headerFields.some((f) => canEditField(base, f))
  const editableLines = inline.some((c) => canEditCollection(base, c))
  const editable = editableHeader || editableLines

  // Opening: the field the user was last in (a record just created reopens as the
  // stored one), else the first one worth typing in. After the modal's own first
  // focus, which goes to its first button.
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (!editable) return
    const timer = setTimeout(() => {
      const form = formRef.current
      if (!form || form.contains(document.activeElement)) return
      const remembered = focusMemoryRef.current
      const target =
        (remembered &&
          form.querySelector<HTMLElement>(`[data-field="${remembered}"] :is(${EDITABLE_INPUT})`)) ||
        form.querySelector<HTMLElement>(`[data-quick] :is(${EDITABLE_INPUT})`)
      target?.focus()
    }, 30)
    return () => clearTimeout(timer)
    // Once, as the record opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const patch = creating ? null : patchBody(resource, base, values)
  // A new record is changed once what it would send differs from what it opened
  // with: an empty line the lines grid keeps at the end is never sent, so it
  // changes nothing (react-hook-form's isDirty would count it).
  const opened = useMemo(
    () =>
      creating ? JSON.stringify(createBody(resource, base, toFormValues(resource, base))) : '',
    [creating, resource, base]
  )
  const createChanged = (v: FormValues): boolean =>
    JSON.stringify(createBody(resource, base, v)) !== opened
  const dirty = creating ? createChanged(values) : !!patch?.changed

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange])

  /** Start again from this row: what the server has now. */
  function rebase(row: Row): void {
    setBase(row)
    form.reset(toFormValues(resource, row))
    setGeneralErrors([])
    setError(null)
    setConflict(null)
    queryClient.setQueryData(recordQueryKey(resource, id), row)
  }

  /**
   * Lists show the change; the record's history has a new entry. Collections of
   * another resource are read again too: a save or an action may add to them (a
   * schedule's Run now queues a run; a primary barcode moves).
   */
  function changed(): void {
    void queryClient.invalidateQueries({ queryKey: ['list', resource.key] })
    for (const c of resource.layout.collections) {
      if (c.source) void queryClient.invalidateQueries({ queryKey: ['list', c.source.resource] })
    }
    void queryClient.invalidateQueries({ queryKey: ['history', resource.key] })
    void queryClient.invalidateQueries({ queryKey: ['ref-options', resource.key] })
  }

  /**
   * F5: the record as the server has it now, with what is drawn from it: its lists of
   * another resource, its FactBoxes, its history, the counts behind its Navigate menu.
   * Lines come with the record itself.
   */
  async function refresh(): Promise<void> {
    if (id == null) return
    for (const c of resource.layout.collections) {
      if (c.source) {
        void queryClient.invalidateQueries({ queryKey: ['list', c.source.resource, 'child'] })
      }
    }
    void queryClient.invalidateQueries({ queryKey: ['factbox'] })
    void queryClient.invalidateQueries({ queryKey: ['count'] })
    void queryClient.invalidateQueries({ queryKey: ['history', resource.key] })
    setRefreshing(true)
    try {
      rebase(await getRecord(resource, id))
    } catch (e) {
      failed(e)
    } finally {
      setRefreshing(false)
    }
  }

  /** A failed write: field errors onto their inputs, a conflict offered, the rest in the alert. */
  function failed(e: unknown): void {
    if (!(e instanceof ApiError)) {
      setError(e)
      return
    }
    if (e.code === 'VERSION_CONFLICT' && e.problem.current) {
      setConflict(e.problem.current)
      return
    }
    const errors = e.problem.errors ?? []
    if (errors.length === 0) {
      setError(e)
      return
    }
    const { byPath, unplaced } = placeErrors(resource, errors)
    for (const [path, fe] of byPath) form.setError(path, { type: fe.code, message: fe.message })
    setGeneralErrors(unplaced)
    if (unplaced.length > 0) setError(e)
  }

  // Autosave (Business Central): a change is saved when the user leaves the field,
  // presses Enter, or closes the record. One save at a time: a change made while one
  // runs is saved right after it.
  const inFlight = useRef<Promise<boolean> | null>(null)
  const created = useRef(false)
  const again = useRef(false)
  /** The body the server last refused: not sent again until something changes. */
  const refused = useRef<string | null>(null)
  const [refusedNow, setRefusedNow] = useState(false)
  /** The latest /calculate answer, read when deciding to create a document. */
  const calcRef = useRef<CalculateResponse | undefined>(undefined)

  /**
   * Whether a new record is worth sending: its required fields filled, and for a
   * document, the server's own /calculate finding nothing a save would refuse.
   * Not a check of the rules (the server makes them on save): only when to try.
   */
  function readyToCreate(values: FormValues): boolean {
    const required = headerFields.filter(
      (f) => f.required && canEditField(base, f) && isShown(resource, f, values)
    )
    if (required.some((f) => toWire(f, values[f.name]) === null)) return false
    if (inline.length > 0) {
      const latest = calcRef.current
      // What /calculate already refuses (OVER_LIMIT included) is shown, not sent.
      if (!latest || latest.errors.length > 0) return false
    }
    return true
  }

  /** The server's row, with what the user typed while it was being saved kept on top. */
  function afterSave(row: Row, sent: FormValues): void {
    const now = form.getValues()
    if (JSON.stringify(now) === JSON.stringify(sent)) {
      rebase(row)
      return
    }
    const merged = toFormValues(resource, row)
    for (const f of headerFields) {
      if (JSON.stringify(now[f.name]) !== JSON.stringify(sent[f.name])) merged[f.name] = now[f.name]
    }
    for (const c of inline) {
      const nowLines = (now[c.name] as FormLine[] | undefined) ?? []
      const sentLines = (sent[c.name] as FormLine[] | undefined) ?? []
      if (JSON.stringify(nowLines) === JSON.stringify(sentLines)) continue
      // Lines added in the save got ids: the server's lines that were not sent with
      // one, in order, are the new lines that were sent, in order.
      const sentIds = new Set(sentLines.map((l) => l.id).filter((x) => x != null))
      const created = ((row[c.name] as Row[] | undefined) ?? []).filter(
        (l) => !sentIds.has(l.id as number)
      )
      const sentNew = sentLines.filter((l) => l.id == null && !isEmptyLine(c, l))
      const ids = new Map(sentNew.map((l, i) => [l._key, created[i]?.id as number | undefined]))
      merged[c.name] = nowLines.map((l) =>
        l.id == null && ids.get(l._key) != null ? { ...l, id: ids.get(l._key) } : l
      )
    }
    setBase(row)
    form.reset(merged)
    queryClient.setQueryData(recordQueryKey(resource, id), row)
  }

  /**
   * One save of what the form holds now. Answers whether nothing is left unsaved.
   */
  async function saveOnce(): Promise<boolean> {
    // Created already (this editor gives way to the stored record's): not twice.
    if (created.current) return true
    const sent = structuredClone(form.getValues())
    const base = baseRef.current
    const creating = isNew(base)
    let body: Record<string, unknown>
    if (creating) {
      if (!createChanged(sent)) return true
      if (!readyToCreate(sent)) return false
      body = createBody(resource, base, sent)
    } else {
      const p = patchBody(resource, base, sent)
      if (!p.changed) return true
      body = p.body
    }
    const key = JSON.stringify(body)
    if (key === refused.current) return false
    setSaving(true)
    try {
      if (creating) {
        const row = await createRecord(resource, body)
        changed()
        const newId = row[resource.idField] as Id
        created.current = true
        queryClient.setQueryData(recordQueryKey(resource, newId), row)
        onDirtyChange?.(false)
        onOpen(newId)
      } else {
        const row = await updateRecord(resource, id!, body)
        changed()
        afterSave(row, sent)
      }
      refused.current = null
      setRefusedNow(false)
      setError(null)
      setGeneralErrors([])
      return true
    } catch (e) {
      refused.current = key
      setRefusedNow(true)
      form.clearErrors()
      failed(e)
      return false
    } finally {
      setSaving(false)
    }
  }

  function save(): Promise<boolean> {
    if (inFlight.current) {
      again.current = true
      return inFlight.current
    }
    const run = (async () => {
      let ok: boolean
      do {
        again.current = false
        ok = await saveOnce()
      } while (again.current)
      return ok
    })()
    inFlight.current = run.finally(() => {
      inFlight.current = null
    })
    return inFlight.current
  }
  useEffect(() => {
    if (saveRef) saveRef.current = save
  })

  /**
   * Quick entry (NAV): Enter in a header field moves to the next field worth
   * typing in (editable, not marked quickEntry: false), Shift+Enter to the
   * previous; past the last one, into the first line of a document. It saves as
   * the field is left. An open dropdown, a multi-line text and the lines' own cells
   * keep their Enter.
   */
  const quickEntry = (e: React.KeyboardEvent<HTMLFormElement>): void => {
    if (e.key !== 'Enter' || e.altKey || e.ctrlKey || e.metaKey) return
    const target = e.target as HTMLElement
    if (target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON') return
    if (target.getAttribute('aria-expanded') === 'true') return
    if (target.closest('td[data-line]')) return
    const here = target.closest<HTMLElement>('[data-quick]')
    if (!here) return
    e.preventDefault()
    e.stopPropagation()
    const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-quick]')]
    const step = e.shiftKey ? -1 : 1
    const inputOf = (el: Element | null | undefined): HTMLElement | null =>
      el?.querySelector<HTMLElement>(
        'input:not([type=hidden]):not([readonly]):not([disabled]), textarea:not([readonly])'
      ) ?? null
    for (let i = stops.indexOf(here) + step; i >= 0 && i < stops.length; i += step) {
      const input = inputOf(stops[i])
      if (input) {
        input.focus()
        if (input instanceof HTMLInputElement && input.type === 'text') input.select()
        return
      }
    }
    // Past the last field: a document's lines, where Enter goes on from cell to cell.
    const firstCell = !e.shiftKey
      ? inputOf(e.currentTarget.querySelector('td[data-line]')?.closest('tr'))
      : null
    if (firstCell) firstCell.focus()
    else void save()
  }

  /** Leaving a field: save once the field's last change is in the form. */
  const saveSoon = (): void => {
    if (!editable) return
    setTimeout(() => void save(), 0)
  }

  async function remove(): Promise<void> {
    setDeleting(true)
    try {
      await deleteRecord(resource, id!, base[resource.versionField ?? 'version'] as number)
      changed()
      setConfirmDelete(false)
      onDirtyChange?.(false)
      notifications.show({ message: t('deleted') })
      onClose()
    } catch (e) {
      setConfirmDelete(false)
      failed(e)
    } finally {
      setDeleting(false)
    }
  }

  /** Keep what I changed, on top of the version the server has now. */
  function keepMine(current: Row): void {
    const mine = patchBody(resource, base, form.getValues()).body
    const merged = toFormValues(resource, current)
    const now = form.getValues()
    for (const key of Object.keys(mine)) {
      if (key !== resource.versionField) merged[key] = now[key]
    }
    setBase(current)
    form.reset(merged)
    setConflict(null)
    queryClient.setQueryData(recordQueryKey(resource, id), current)
  }

  function actionDone(result: ActionResult): void {
    setAction(null)
    changed()
    const body = result.body as Row | null
    const resultId = body?.[resource.idField]
    if (result.status === 201 && typeof resultId === 'number' && resultId !== id) {
      // The action made another record of this resource (a reversal): show it.
      queryClient.setQueryData(recordQueryKey(resource, resultId), body)
      onOpen(resultId)
    } else if (body && resultId === id && body._meta) {
      rebase(body)
    } else {
      void queryClient.invalidateQueries({ queryKey: recordQueryKey(resource, id) })
      if (id != null) void getRecord(resource, id).then(rebase, failed)
    }
  }

  // Documents: live totals from the server while the user edits (nothing saved).
  // Only documents with editable lines are calculated. Worked out inside the memo, from
  // its own inputs: a flag from outside makes the React Compiler give up on this component.
  // A stored draft is calculated as it stands too (its body is just the version): the
  // server reports warnings only there, so a saved draft without taxes still says why.
  const draft = useMemo(() => {
    const lines = inlineCollections(resource)
    if (!lines.some((c) => canEditCollection(base, c))) return null
    return creating ? createBody(resource, base, values) : patchBody(resource, base, values).body
  }, [creating, resource, base, values])
  const calcOn = draft != null && (dirty || !creating)
  const [debouncedDraft] = useDebouncedValue(draft, 400)
  const calc = useQuery<CalculateResponse>({
    queryKey: ['calculate', resource.key, id ?? 'new', debouncedDraft],
    queryFn: () => calculateRecord(resource, id, debouncedDraft!),
    enabled: debouncedDraft != null && calcOn,
    placeholderData: (prev) => prev,
    retry: false,
    staleTime: Infinity
  })
  // The previous answer stays while the next is computed, never once calculating stops
  // (a posted document, a cancelled new one).
  const calcData = calcOn ? calc.data : undefined
  useEffect(() => {
    calcRef.current = calc.isFetching ? undefined : calcData
  })
  const computed = (dirty && calcData?.document) || base
  // What a save would refuse now: on the inputs and cells, the rest in a list.
  const calcErrors = useMemo(
    () => placeErrors(resource, calcData?.errors ?? []),
    [resource, calcData]
  )
  // What read-only fields show: the server's values (recalculated while editing a document).
  const shown = useMemo(() => toFormValues(resource, computed), [resource, computed])

  const recordActions = useMemo(() => {
    if (creating || isNewRecordMeta(base._meta) || !base._meta) return []
    return base._meta.actions
      .map((a) => ({
        action: resource.actions.find((x) => x.scope === 'record' && x.name === a.name),
        confirm: a.confirm
      }))
      .filter((a): a is { action: MetaAction; confirm: string | null } => !!a.action)
      .filter((a) => overrides[resource.key]?.actions?.[a.action.name] !== null)
  }, [base, creating, resource.actions, resource.key])

  const meta = !creating && base._meta && !isNewRecordMeta(base._meta) ? base._meta : null
  const fieldError = (path: string): string | undefined =>
    form.getFieldState(path, form.formState).error?.message ?? calcErrors.byPath.get(path)?.message

  const titleText = creating ? '' : recordTitle(resource, base, language)
  const title = titleText ? `${resource.labelOne} ${titleText}` : resource.labelOne
  const badge = creating ? <Badge>{t('creating')}</Badge> : undefined
  // No Save button: the autosave's state goes to the modal's dot. A record not
  // created yet is not saved, typed in or not.
  useReportSaveState(saving ? 'saving' : creating || dirty ? 'unsaved' : 'saved')

  // A refused save: the user may give the changes up (there is nothing to undo otherwise).
  const discardAction: PageAction = {
    key: 'discard',
    label: t('discardChanges'),
    onClick: () => {
      refused.current = null
      setRefusedNow(false)
      if (creating) onClose()
      else rebase(base)
    }
  }
  const deleteAction: PageAction = {
    key: 'delete',
    label: t('delete'),
    hotkey: DELETE_HOTKEY,
    danger: true,
    disabled: dirty,
    title: dirty ? t('saveFirst') : undefined,
    onClick: () => setConfirmDelete(true)
  }
  const navigateAction = useNavigateAction(
    resource,
    creating ? null : base,
    resource.versionField ? base[resource.versionField] : undefined
  )
  const actions: ActionGroups = [
    editable && refusedNow && dirty ? [discardAction] : [],
    meta?.can.delete ? [deleteAction] : [],
    // The record's own actions, as /meta and _meta.actions name them.
    recordActions.map((a) => ({
      key: `action:${a.action.name}`,
      label: a.action.label,
      disabled: dirty,
      title: dirty ? t('saveFirst') : undefined,
      onClick: () => setAction(a)
    })),
    // The server prints what is stored: changes not saved yet would be missing.
    // _meta.can.print is the record's own answer (a draft price change does not print).
    meta?.can.print && !creating && id != null
      ? [
          {
            key: 'print',
            label: `${t('print')}...`,
            hotkey: 'mod+p',
            disabled: dirty,
            title: dirty ? t('saveFirst') : undefined,
            onClick: () => setPrinting(true)
          }
        ]
      : [],
    navigateAction ? [navigateAction] : [],
    // Changes not saved yet would be lost: save (leave the field) first.
    !creating && id != null
      ? [
          {
            key: 'refresh',
            label: t('refresh'),
            hotkey: 'f5',
            loading: refreshing,
            disabled: dirty,
            title: dirty ? t('saveFirst') : undefined,
            onClick: () => void refresh()
          }
        ]
      : []
  ]

  const summary = resource.layout.summary
    .map((name) => resource.fields.find((f) => f.name === name))
    .filter((f) => !!f)

  /** One header field: its input, a stop for quick entry when editable. */
  const renderField = (f: MetaField): ReactNode => {
    const editableField = canEditField(base, f)
    const Input = overrides[resource.key]?.fields?.[f.name] ?? FieldInput
    return (
      <div
        key={f.name}
        data-field={f.name}
        // A stop for Enter (quick entry): editable and not marked to skip. A
        // multi-line text (notes) is one only when the server says so: Enter
        // types a line break there, so it would end the walk.
        data-quick={
          (editableField &&
            (f.format === 'multiline' ? f.quickEntry === true : f.quickEntry !== false)) ||
          undefined
        }
        style={f.format === 'multiline' ? { gridColumn: '1 / -1' } : undefined}
      >
        <Controller
          control={form.control}
          name={f.name}
          render={({ field, fieldState }) => (
            <Input
              field={f}
              value={editableField ? field.value : shown[f.name]}
              onChange={field.onChange}
              onBlur={field.onBlur}
              readOnly={!editableField}
              error={fieldState.error?.message ?? calcErrors.byPath.get(f.name)?.message}
              row={computed}
              filled={
                editableField && dirty && toWire(f, field.value) === null
                  ? formatValue(f, computed[f.name], computed, language) || undefined
                  : undefined
              }
            />
          )}
        />
      </div>
    )
  }

  const details = (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      ref={formRef}
      onBlurCapture={saveSoon}
      onFocusCapture={(e) => {
        const name = (e.target as HTMLElement).closest<HTMLElement>('[data-field]')?.dataset.field
        if (name) focusMemoryRef.current = name
      }}
      onKeyDownCapture={quickEntry}
    >
      {/* Enter in a field saves. */}
      <button type="submit" hidden />
      <Stack gap="md">
        {conflict && (
          <Alert color="yellow" title={t('conflictTitle')}>
            <Text size="sm">{t('conflictBody')}</Text>
            <Group mt="sm" gap="xs">
              <Button size="xs" variant="default" onClick={() => rebase(conflict)}>
                {t('reload')}
              </Button>
              <Button size="xs" onClick={() => keepMine(conflict)}>
                {t('keepMine')}
              </Button>
            </Group>
          </Alert>
        )}
        {error != null && generalErrors.length === 0 && <ErrorAlert error={error} />}

        {resource.layout.sections.map((section) => {
          const parts = sectionParts(section)
          const fieldsOf = (list: string[]): MetaField[] =>
            list
              .map((name) => headerFields.find((f) => f.name === name))
              .filter((f) => !!f && isShown(resource, f, values)) as MetaField[]
          const fields = fieldsOf(section.fields)
          if (fields.length === 0) return null
          const additional = fieldsOf(parts.additional)
          // A field with an error is never hidden: its section opens, "Show more" too.
          const faulty = (list: MetaField[]): boolean => list.some((f) => !!fieldError(f.name))
          const single = resource.layout.sections.length === 1
          return (
            <RecordSection
              key={section.name}
              name={section.name}
              label={single ? null : section.label}
              columns={section.columns}
              fields={fields}
              additional={additional}
              promoted={fieldsOf(parts.promoted).map((f) => ({
                field: f,
                text: formatValue(f, computed[f.name], computed, language)
              }))}
              open={single || !sections.collapsed.includes(section.name) || faulty(fields)}
              more={sections.more.includes(section.name) || faulty(additional)}
              onToggle={() => setSections((s) => toggled(s, 'collapsed', section.name))}
              onToggleMore={() => setSections((s) => toggled(s, 'more', section.name))}
              renderField={renderField}
            />
          )
        })}

        {resource.layout.collections.map((c) =>
          c.source === null ? (
            <CollectionGrid
              key={c.name}
              collection={c}
              control={form.control}
              row={base}
              parent={computed}
              calculated={dirty ? (calcData?.document[c.name] as Row[] | undefined) : undefined}
              errorAt={fieldError}
            />
          ) : creating ? null : (
            <ChildList key={c.name} collection={c} parentId={id!} parent={base} />
          )
        )}

        {summary.length > 0 && (
          <Group justify="flex-end" gap="xl">
            {summary.map((f) => (
              <Stack key={f.name} gap={0} align="flex-end">
                <Text size="xs" c="dimmed">
                  {f.label}
                </Text>
                <Text fw={700}>{formatValue(f, computed[f.name], computed, language)}</Text>
              </Stack>
            ))}
          </Group>
        )}
      </Stack>
    </form>
  )

  // The layout's tabs in its order: history is built in, a custom one needs a
  // panel in the override registry (what this resource's layout cannot express).
  const tabs = creating
    ? []
    : resource.layout.tabs.filter((x) =>
        x.custom
          ? !!overrides[resource.key]?.tabs?.[x.name]
          : x.name === 'history' && resource.can.history
      )

  // The notifications bar: what a save refused or would refuse with no input to show
  // it on, then the server's warnings. Over the tabs, so it shows on any of them.
  const notices: Notice[] = [
    ...generalErrors.map((e) => ({
      key: `save:${e.field}:${e.code}`,
      kind: 'error' as const,
      message: e.message,
      field: e.field || undefined
    })),
    ...calcErrors.unplaced.map((e) => ({
      key: `calc:${e.field}:${e.code}`,
      kind: 'error' as const,
      message: e.message,
      field: e.field || undefined
    })),
    ...(calcData?.warnings ?? [])
      .filter((w) => !hiddenNotices.includes(`${resource.key}:${w.code}`))
      .map((w) => ({
        key: `warn:${w.field}:${w.code}`,
        kind: 'warning' as const,
        message: w.message,
        field: w.field || undefined,
        hideable: true,
        code: w.code
      }))
  ].filter((n) => !dismissed.includes(n.key))

  /** A notice's field: the details tab, then its input (a line's cell for "lines[1].x"). */
  const goToField = (path: string): void => {
    setTab('details')
    setTimeout(() => {
      const line = /^(\w+)\[(\d+)\]\.(\w+)$/.exec(path)
      const c = line ? inline.find((x) => x.name === line[1]) : undefined
      const col = line ? (c?.columns.findIndex((x) => x.name === line[3]) ?? -1) : -1
      // In this record's form: another record of the same kind may be open under it.
      const root = formRef.current ?? document
      const cell = line
        ? root.querySelector(
            `table[data-collection="${line[1]}"] td[data-line="${line[2]}"][data-col="${Math.max(0, col)}"]`
          )
        : root.querySelector(`[data-field="${path.split('.')[0]}"]`)
      const input = cell?.querySelector<HTMLElement>('input:not([type=hidden]), textarea, button')
      cell?.scrollIntoView({ block: 'nearest' })
      input?.focus()
    }, 0)
  }

  const noticeBar = (
    <NotificationBar
      notices={notices}
      onGoTo={goToField}
      onDismiss={(key) => setDismissed((d) => [...d, key])}
      onHide={(n) => n.code && hideNotice(`${resource.key}:${n.code}`)}
    />
  )

  const main = (
    <>
      {tabs.length > 0 ? (
        // The tabs stay put; what is under them scrolls in its own box.
        <Tabs value={tab} onChange={setTab} keepMounted={false} className={classes.tabs}>
          <Tabs.List mb="xs" className={classes.tabList}>
            <Tabs.Tab value="details">{t('details')}</Tabs.Tab>
            {tabs.map((x) => (
              <Tabs.Tab key={x.name} value={x.name}>
                {x.label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          <div className={classes.scroll}>
            <Tabs.Panel value="details">{details}</Tabs.Panel>
            {tabs.map((x) => {
              const Panel = x.custom ? overrides[resource.key]?.tabs?.[x.name] : undefined
              return (
                <Tabs.Panel key={x.name} value={x.name}>
                  {/* A failing tab leaves the record and its other tabs usable. */}
                  <ErrorBoundary scope={`tab:${resource.key}.${x.name}`} resetKey={id}>
                    {Panel ? (
                      <Panel
                        resource={resource}
                        tab={x}
                        record={base}
                        dirty={dirty}
                        onChanged={() => {
                          changed()
                          if (id != null) void getRecord(resource, id).then(rebase, failed)
                        }}
                      />
                    ) : (
                      <HistoryTab resource={resource} id={id!} />
                    )}
                  </ErrorBoundary>
                </Tabs.Panel>
              )
            })}
          </div>
        </Tabs>
      ) : (
        <div className={classes.scroll}>{details}</div>
      )}
    </>
  )
  // FactBoxes beside the record as last saved: none while it is new.
  const factboxes =
    creating || !hasFactBoxes(resource) ? null : <FactBoxPane resource={resource} record={base} />

  const body = (
    <>
      {/* The record's content scrolls in its own box, its scrollbar left of the
          FactBox pane, which scrolls on its own (RecordView.module.css). */}
      <div className={classes.layout}>
        <div className={classes.main}>{main}</div>
        {factboxes}
      </div>
      <ConfirmDialog
        opened={confirmDelete}
        title={t('deleteTitle')}
        danger
        confirmLabel={t('delete')}
        loading={deleting}
        onConfirm={() => void remove()}
        onCancel={() => setConfirmDelete(false)}
      >
        {t('deleteBody', { name: titleText || resource.labelOne })}
      </ConfirmDialog>
      {printing && id != null && (
        <PrintDialog resource={resource} id={id} title={title} onClose={() => setPrinting(false)} />
      )}
      {action && (
        <ActionDialog
          action={action.action}
          recordId={id}
          version={
            resource.versionField ? (base[resource.versionField] as number | undefined) : undefined
          }
          confirmText={action.confirm}
          run={overrides[resource.key]?.actions?.[action.action.name] ?? undefined}
          onClose={() => setAction(null)}
          onDone={actionDone}
          onConflict={(current) => {
            setAction(null)
            if (current) setConflict(current)
            else if (id != null) void getRecord(resource, id).then(setConflict, failed)
          }}
        />
      )}
    </>
  )

  // renderFrame only lays the parts out; the handlers in them (which read the autosave's
  // refs) run on clicks and blurs, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  return renderFrame({ title, badge, actions, body, notices: noticeBar })
}
