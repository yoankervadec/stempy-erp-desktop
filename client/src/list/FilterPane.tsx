import {
  ActionIcon,
  Button,
  CloseButton,
  Group,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  UnstyledButton
} from '@mantine/core'
import { useMemo, useState } from 'react'
import type { MetaField, MetaResource } from '../api/types'
import { useMeta } from '../platform/meta'
import { usePreference } from '../platform/preferences'
import { useText } from '../platform/useText'
import { openHelp } from '../platform/help'
import { compileExpression, FilterError, localToday } from './filterExpression'
import classes from './FilterPane.module.css'
import {
  choiceLabelKey,
  defaultChoice,
  expressionFilter,
  filterableFields,
  filterChoices,
  MAX_FILTERS,
  needsValue,
  toExpression,
  type AppliedFilter,
  type FilterChoice
} from './filters'
import { FilterValueInput, type FilterValue } from './FilterValueInput'
import { ViewsSection, type ViewsControl } from './ViewsSection'
import { isDropdownEscape } from '../platform/hotkeys'

let nextId = 0
const newId = (): string => `f${++nextId}`

/** Simple: field, operator, value, chosen. Advanced: each filter typed as text, as in NAV. */
type FilterMode = 'simple' | 'advanced'
const isFilterMode = (v: unknown): v is FilterMode => v === 'simple' || v === 'advanced'

/**
 * The guided form: field, then operator, then a value typed for both. Adds a
 * filter, or changes one (`initial`, a guided filter being edited).
 */
function FilterForm({
  fields,
  initial,
  onApply,
  onCancel
}: {
  fields: MetaField[]
  initial?: AppliedFilter & { choice: FilterChoice }
  onApply: (filter: AppliedFilter) => void
  onCancel: () => void
}): React.JSX.Element {
  const t = useText()
  // Kept from render to render: new options would drop the highlighted one (Enter would pick nothing).
  const fieldOptions = useMemo(
    () => fields.map((f) => ({ value: f.name, label: f.label })),
    [fields]
  )
  const [fieldName, setFieldName] = useState<string | null>(initial?.field ?? null)
  const [choice, setChoice] = useState<FilterChoice | null>(initial?.choice ?? null)
  const [value, setValue] = useState<FilterValue | null>(
    initial ? { value: initial.value, display: initial.display } : null
  )
  // The value input starts from the filter's own until the field or operator changes.
  const [startValue, setStartValue] = useState<unknown>(initial?.value)
  const field = fields.find((f) => f.name === fieldName)
  const choices = field ? filterChoices(field) : []
  const ready = !!field && !!choice && (!needsValue(choice) || value !== null)

  return (
    <Stack
      gap={6}
      className={classes.form}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !isDropdownEscape(e)) onCancel()
      }}
    >
      <Select
        label={t('field')}
        searchable
        // Type part of a name, Enter: the first match. On open too: otherwise the
        // dropdown opening on the first key clears the match Enter would take.
        selectFirstOptionOnChange
        selectFirstOptionOnDropdownOpen
        autoFocus={!initial}
        data={fieldOptions}
        value={fieldName}
        onChange={(name) => {
          const f = fields.find((x) => x.name === name)
          setFieldName(name)
          setChoice(f ? defaultChoice(f) : null)
          setValue(null)
          setStartValue(undefined)
        }}
      />
      {field && (
        <Select
          label={t('operator')}
          allowDeselect={false}
          data={choices.map((c) => ({ value: c, label: t(choiceLabelKey(field, c)) }))}
          value={choice}
          onChange={(c) => {
            setChoice(c as FilterChoice)
            setValue(null)
            setStartValue(undefined)
          }}
        />
      )}
      {field && choice && (
        <FilterValueInput
          key={`${field.name}:${choice}`}
          field={field}
          choice={choice}
          initial={startValue}
          onChange={setValue}
        />
      )}
      <Group gap="xs" justify="flex-end">
        <Button variant="default" onClick={onCancel}>
          {t('cancel')}
        </Button>
        <Button
          disabled={!ready}
          onClick={() => {
            if (!field || !choice) return
            onApply({
              id: initial?.id ?? newId(),
              field: field.name,
              choice,
              value: needsValue(choice) ? value?.value : undefined,
              display: needsValue(choice) ? (value?.display ?? '') : ''
            })
          }}
        >
          {t('apply')}
        </Button>
      </Group>
    </Stack>
  )
}

/** What a typed expression says is wrong with it, in the client's words; null when it reads. */
function useExpressionError(): (field: MetaField, text: string) => string | null {
  const t = useText()
  const { resources } = useMeta()
  return (field, text) => {
    try {
      compileExpression(field, text, { today: localToday(), resources })
      return null
    } catch (e) {
      return e instanceof FilterError ? t(e.key, e.params) : String(e)
    }
  }
}

/**
 * A filter typed as text. Enter or leaving the input applies it; a blank one is
 * removed; Escape puts back what was there. What cannot be read is not applied:
 * its message stays under the input.
 */
function ExpressionInput({
  field,
  initial,
  autoFocus,
  onCommit,
  onCancel
}: {
  field: MetaField
  initial: string
  autoFocus?: boolean
  /** The text, trimmed; '' to remove the filter. */
  onCommit: (text: string) => void
  onCancel?: () => void
}): React.JSX.Element {
  const errorOf = useExpressionError()
  const [text, setText] = useState(initial)
  const [tried, setTried] = useState(false)
  const error = tried ? errorOf(field, text) : null
  const commit = (): boolean => {
    const trimmed = text.trim()
    if (trimmed !== '' && errorOf(field, trimmed)) {
      setTried(true)
      return false
    }
    onCommit(trimmed)
    return true
  }
  return (
    <TextInput
      size="xs"
      aria-label={field.label}
      autoFocus={autoFocus}
      spellCheck={false}
      value={text}
      error={error}
      onChange={(e) => setText(e.currentTarget.value)}
      onBlur={() => {
        if (text.trim() !== initial.trim()) commit()
        else onCancel?.()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          setText(initial)
          setTried(false)
          onCancel?.()
        }
      }}
    />
  )
}

/** The syntax of typed filters: the full cheatsheet, beside the mode switch. */
function SyntaxHelp(): React.JSX.Element {
  const t = useText()
  return (
    <ActionIcon
      variant="subtle"
      size="sm"
      aria-label={t('filterHelp')}
      title={t('filterHelp')}
      onClick={() => openHelp('filters')}
    >
      ?
    </ActionIcon>
  )
}

/** A filter as text: its expression, or its operator and value. */
function summary(
  t: ReturnType<typeof useText>,
  field: MetaField | undefined,
  f: AppliedFilter
): string {
  if (f.choice === 'expression') return f.display
  const label = field ? t(choiceLabelKey(field, f.choice)) : f.choice
  return f.display ? `${label} ${f.display}` : label
}

/**
 * The filter pane on the left of a list, as in Business Central: the applied
 * conditions one per row, each open to change, and a way to add one. Every
 * condition must hold. In the advanced mode each is typed as an expression
 * (filterExpression.ts).
 */
export function FilterPane({
  resource,
  filters,
  onChange,
  onClose,
  views
}: {
  resource: MetaResource
  filters: AppliedFilter[]
  onChange: (filters: AppliedFilter[]) => void
  onClose: () => void
  views: ViewsControl
}): React.JSX.Element {
  const t = useText()
  const [mode, setMode] = usePreference<FilterMode>('list.filterMode', 'simple', isFilterMode)
  const [adding, setAdding] = useState(false)
  /** Advanced: the field picked for a new filter, whose text is being typed. */
  const [newField, setNewField] = useState<string | null>(null)
  /** The filter open for change. */
  const [editing, setEditing] = useState<string | null>(null)
  // Once per resource: the field pickers keep their options (and highlight) while the list reloads.
  const filterable = useMemo(() => filterableFields(resource), [resource])
  const filterableOptions = useMemo(
    () => filterable.map((f) => ({ value: f.name, label: f.label })),
    [filterable]
  )
  const full = filters.length >= MAX_FILTERS
  const fieldOf = (name: string): MetaField | undefined =>
    resource.fields.find((x) => x.name === name)

  const replace = (id: string, next: AppliedFilter | null): void =>
    onChange(
      next ? filters.map((x) => (x.id === id ? next : x)) : filters.filter((x) => x.id !== id)
    )

  /** A typed expression applied to a filter: unchanged, removed, or now that text. */
  const commitText = (f: AppliedFilter, field: MetaField, text: string): void => {
    setEditing(null)
    if (text === '') replace(f.id, null)
    else if (text !== toExpression(field, f)) replace(f.id, expressionFilter(f.id, f.field, text))
  }

  const remove = (f: AppliedFilter): React.JSX.Element => (
    <CloseButton
      size="sm"
      aria-label={t('removeFilter')}
      title={t('removeFilter')}
      onClick={() => replace(f.id, null)}
    />
  )

  const row = (f: AppliedFilter): React.JSX.Element => {
    const field = fieldOf(f.field)
    const label = field?.label ?? f.field

    // Advanced, or a typed filter being changed: the text itself.
    if (field && (mode === 'advanced' || (editing === f.id && f.choice === 'expression'))) {
      return (
        <div key={f.id} className={classes.expression}>
          <Group gap={4} wrap="nowrap" justify="space-between">
            <Text size="sm" fw={600} truncate>
              {label}
            </Text>
            {remove(f)}
          </Group>
          <ExpressionInput
            // A new text from outside (a view chosen, Alt+F3) starts it again.
            key={`${f.id}:${toExpression(field, f)}`}
            field={field}
            initial={toExpression(field, f)}
            autoFocus={editing === f.id}
            onCommit={(text) => commitText(f, field, text)}
            onCancel={() => setEditing(null)}
          />
        </div>
      )
    }

    // Simple: a guided filter being changed reopens its form.
    if (field && editing === f.id && f.choice !== 'expression') {
      return (
        <FilterForm
          key={f.id}
          fields={filterable}
          initial={f as AppliedFilter & { choice: FilterChoice }}
          onApply={(next) => {
            replace(f.id, next)
            setEditing(null)
          }}
          onCancel={() => setEditing(null)}
        />
      )
    }

    const text = summary(t, field, f)
    return (
      <div key={f.id} className={classes.filter}>
        <UnstyledButton
          className={classes.filterText}
          title={t('editFilter')}
          disabled={!field}
          onClick={() => {
            setAdding(false)
            setEditing(f.id)
          }}
        >
          <Text size="sm" fw={600} truncate>
            {label}
          </Text>
          <Text size="sm" truncate title={text}>
            {text}
          </Text>
        </UnstyledButton>
        {remove(f)}
      </div>
    )
  }

  const pickedField = newField ? fieldOf(newField) : undefined

  return (
    <aside className={classes.pane} aria-label={t('filters')}>
      <Group justify="space-between" wrap="nowrap" className={classes.paneHeader}>
        <Text fw={600} size="sm">
          {t('filters')}
          {filters.length > 0 && ` (${filters.length})`}
        </Text>
        <CloseButton size="sm" aria-label={t('close')} title={t('close')} onClick={onClose} />
      </Group>

      <ViewsSection control={views} />

      <Group gap={4} wrap="nowrap" className={classes.mode}>
        <SegmentedControl
          size="xs"
          fullWidth
          style={{ flex: 1 }}
          aria-label={t('filterMode')}
          value={mode}
          onChange={(v) => {
            setMode(v as FilterMode)
            setEditing(null)
            setAdding(false)
            setNewField(null)
          }}
          data={[
            { value: 'simple', label: t('filterModeSimple') },
            { value: 'advanced', label: t('filterModeAdvanced') }
          ]}
        />
        <SyntaxHelp />
      </Group>

      {filters.length === 0 && !adding && (
        <Text size="sm" c="dimmed" px={8} py={6}>
          {t('noFilters')}
        </Text>
      )}

      {filters.map(row)}

      {adding && mode === 'simple' && (
        <FilterForm
          fields={filterable}
          onApply={(f) => {
            onChange([...filters, f])
            setAdding(false)
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      {adding && mode === 'advanced' && (
        <div className={classes.expression}>
          {pickedField ? (
            <>
              <Text size="sm" fw={600} truncate>
                {pickedField.label}
              </Text>
              <ExpressionInput
                field={pickedField}
                initial=""
                autoFocus
                onCommit={(text) => {
                  if (text !== '')
                    onChange([...filters, expressionFilter(newId(), pickedField.name, text)])
                  setAdding(false)
                  setNewField(null)
                }}
                onCancel={() => {
                  setAdding(false)
                  setNewField(null)
                }}
              />
            </>
          ) : (
            <Select
              size="xs"
              label={t('field')}
              searchable
              selectFirstOptionOnChange
              selectFirstOptionOnDropdownOpen
              autoFocus
              data={filterableOptions}
              value={null}
              onChange={setNewField}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && !isDropdownEscape(e)) setAdding(false)
              }}
            />
          )}
        </div>
      )}

      {!adding && (
        <Group gap={0} justify="space-between" px={4} py={4}>
          <UnstyledButton
            className={classes.link}
            disabled={full}
            title={full ? t('tooManyFilters', { max: MAX_FILTERS }) : undefined}
            onClick={() => {
              setEditing(null)
              setAdding(true)
            }}
          >
            + {t('addFilter')}
          </UnstyledButton>
          {filters.length > 1 && (
            <UnstyledButton className={classes.link} onClick={() => onChange([])}>
              {t('clearFilters')}
            </UnstyledButton>
          )}
        </Group>
      )}
    </aside>
  )
}
