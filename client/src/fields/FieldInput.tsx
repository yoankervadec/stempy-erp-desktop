import { isNewWindowClick } from '../platform/hotkeys'
import {
  ActionIcon,
  Checkbox,
  PasswordInput,
  Select,
  Textarea,
  TextInput,
  type MantineSize
} from '@mantine/core'
import type { FilterNode, MetaField, MetaParam, Row } from '../api/types'
import { formatValue } from '../platform/format'
import { useContext, useEffect, useRef } from 'react'
import { clearFieldRevert, sameValue, setFieldRevert } from '../platform/fieldRevert'
import { MetaContext, useLanguage } from '../platform/meta'
import { useText } from '../platform/useText'
import { useRecordStack } from '../record/recordStackContext'
import { useDrillDown } from '../platform/useDrillDown'
import { toWire } from '../record/values'
import { DateField } from './DateField'
import { LookupInput } from './LookupInput'
import { lookupWhere as lookupWhereOf } from './paramLookup'
import { ReferencePicker } from './ReferencePicker'

/** An arrow out of a box: open the record a reference names. */
function OpenIcon(): React.JSX.Element {
  return (
    <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden>
      <path
        d="M5 2H2v8h8V7M7 1h4v4M11 1 5.5 6.5"
        stroke="currentColor"
        strokeWidth="1.4"
        fill="none"
      />
    </svg>
  )
}

/**
 * The button that opens the record a reference names, in a modal over this one
 * (a customer from its invoice). Only with a value, and for a resource the user
 * can read. Not a Tab stop, and a click does not open the input's dropdown.
 */
function useOpenReference(
  field: MetaField | MetaParam,
  value: unknown
): Pick<React.ComponentProps<typeof TextInput>, 'leftSection' | 'leftSectionPointerEvents'> {
  const t = useText()
  const stack = useRecordStack()
  const meta = useContext(MetaContext)
  const target = field.type === 'reference' ? field.ref : undefined
  if (!stack || !target || typeof value !== 'number') return {}
  if (!meta?.resources.some((r) => r.key === target)) return {}
  return {
    leftSectionPointerEvents: 'all',
    leftSection: (
      <ActionIcon
        variant="subtle"
        size="xs"
        tabIndex={-1}
        aria-label={t('openRecord')}
        title={t('openRecord')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation()
          stack.open(target, value)
        }}
      >
        <OpenIcon />
      </ActionIcon>
    )
  }
}

/**
 * A field whose value leads somewhere (its /meta drillDown: a journal entry's
 * source document): the same button, opening what the link names for this row.
 * Nothing while the link leads nowhere (a manual entry, a new record).
 */
function useOpenDrillDown(
  field: MetaField | MetaParam,
  row: Row | undefined,
  value: unknown
): Pick<React.ComponentProps<typeof TextInput>, 'leftSection' | 'leftSectionPointerEvents'> {
  const t = useText()
  const drill = useDrillDown()
  const link = 'drillDown' in field ? field.drillDown : undefined
  if (!link || !row || value === null || value === undefined || value === '') return {}
  const target = drill.resolve(link, { row })
  if (!target) return {}
  return {
    leftSectionPointerEvents: 'all',
    leftSection: (
      <ActionIcon
        variant="subtle"
        size="xs"
        tabIndex={-1}
        aria-label={t('followLink')}
        title={t('followLink')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation()
          drill.open(target, { newWindow: isNewWindowClick(e) })
        }}
      >
        <OpenIcon />
      </ActionIcon>
    )
  }
}

export interface FieldInputProps {
  field: MetaField | MetaParam
  /** The form value (see record/values.ts). */
  value: unknown
  onChange: (value: unknown) => void
  onBlur?: () => void
  readOnly?: boolean
  /** A message under the input, or true for a red edge only (grid cells). */
  error?: string | boolean
  /** The row the value belongs to: its _refs name references and currencies. */
  row?: Row
  /** A document line's header: the currency of "invoice.currencyId". */
  parent?: Row
  /**
   * What the server fills in while the input stays empty (from /calculate), as
   * text: shown as a hint, never put into the form, so the field stays left out.
   */
  filled?: string
  /**
   * A param with a lookup: the conditions narrowing its picker, with the form's
   * other values (see lookupWhere).
   */
  lookupWhere?: FilterNode
  /** In a grid cell: no label, smaller. */
  compact?: boolean
  size?: MantineSize
}

/**
 * The editor of one value, chosen by its type. Read-only values are shown
 * formatted, as in lists. Required marks and limits come from /meta; the
 * server checks them again on save. Escape in it, once changed, puts back the value
 * it had when the user entered it (platform/fieldRevert.ts).
 */
export function FieldInput(props: FieldInputProps): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  useEffect(() => {
    latest.current = props
  })
  /**
   * The value before the user's first key or click in the field since it got the focus
   * (a record may focus a field while it still loads: its value then is not the one).
   */
  const atEntry = useRef<{ value: unknown } | null>(null)
  useEffect(() => {
    const el = box.current
    return () => {
      if (el) clearFieldRevert(el)
    }
  }, [])
  const within = (target: EventTarget | null): boolean =>
    target instanceof Node && !!box.current?.contains(target)
  const entering = (): void => {
    if (!atEntry.current && !latest.current.readOnly)
      atEntry.current = { value: latest.current.value }
  }
  return (
    // No box of its own: the layout sees the input alone. Its dropdown's events come
    // through too (React's tree), though it is drawn elsewhere.
    <div
      ref={box}
      style={{ display: 'contents' }}
      onKeyDownCapture={(e) => e.key !== 'Escape' && entering()}
      onMouseDownCapture={entering}
      onPasteCapture={entering}
      onInputCapture={entering}
      onFocus={(e) => {
        if (within(e.relatedTarget) || !box.current) return
        atEntry.current = null
        setFieldRevert(box.current, () => {
          const was = atEntry.current
          const { value, onChange, readOnly } = latest.current
          if (!was || readOnly || sameValue(value, was.value)) return false
          onChange(was.value)
          return true
        })
      }}
      onBlur={(e) => {
        if (within(e.relatedTarget) || !box.current) return
        atEntry.current = null
        clearFieldRevert(box.current)
      }}
    >
      <FieldEditor {...props} />
    </div>
  )
}

function FieldEditor({
  field,
  value,
  onChange,
  onBlur,
  readOnly,
  error,
  row,
  parent,
  filled,
  lookupWhere,
  compact,
  size
}: FieldInputProps): React.JSX.Element {
  const t = useText()
  const language = useLanguage()
  const openReference = useOpenReference(field, value)
  const openDrillDown = useOpenDrillDown(field, row, value)
  const label = compact ? undefined : field.label
  const common = {
    label,
    'aria-label': field.label,
    error,
    size: size ?? 'xs',
    required: !readOnly && field.required,
    onBlur,
    placeholder: filled
  }
  const format = 'format' in field ? field.format : undefined
  // An action param to mask and never keep (a password).
  const secret = 'secret' in field && field.secret === true

  if (readOnly) {
    if (field.type === 'boolean' && compact) {
      return <Checkbox aria-label={field.label} checked={!!value} readOnly size="xs" />
    }
    const shown = formatValue(field, toWire(field, value), row, language, parent)
    if ((format === 'multiline' || field.type === 'json' || field.type === 'map') && !compact) {
      return (
        <Textarea
          {...common}
          value={shown}
          readOnly
          variant="filled"
          autosize
          maxRows={8}
          styles={
            field.type === 'json'
              ? { input: { fontFamily: 'var(--mantine-font-family-monospace)' } }
              : undefined
          }
        />
      )
    }
    return (
      <TextInput
        {...common}
        {...openReference}
        {...openDrillDown}
        value={shown}
        readOnly
        variant="filled"
        styles={{
          input: {
            textAlign: field.type === 'decimal' || field.type === 'integer' ? 'right' : undefined
          }
        }}
      />
    )
  }

  switch (field.type) {
    case 'boolean':
      return (
        <Checkbox
          label={label}
          aria-label={field.label}
          checked={!!value}
          onChange={(e) => onChange(e.currentTarget.checked)}
          onBlur={onBlur}
          error={error}
          size="xs"
          mt={compact ? 0 : 'lg'}
        />
      )
    case 'enum':
      return (
        <Select
          {...common}
          data={(field.values ?? []).map((v) => ({ value: v.value, label: v.label }))}
          value={(value as string | null) ?? null}
          onChange={(v) => onChange(v)}
          clearable={!field.required}
        />
      )
    case 'reference':
      return (
        <ReferencePicker
          {...common}
          {...openReference}
          allowCreate
          resource={field.ref!}
          value={(value as number | null) ?? null}
          selected={row?._refs?.[field.name] ?? null}
          onChange={(id) => onChange(id)}
        />
      )
    case 'string':
      if ('lookup' in field && field.lookup) {
        return (
          <LookupInput
            {...common}
            lookup={field.lookup}
            // A field's lookup has fixed conditions only, so no form values are needed.
            where={lookupWhere ?? lookupWhereOf(field.lookup, [], {})}
            value={(value as string) ?? ''}
            onChange={onChange}
            maxLength={field.maxLength}
          />
        )
      }
      if (secret) {
        return (
          <PasswordInput
            {...common}
            value={(value as string) ?? ''}
            onChange={(e) => onChange(e.currentTarget.value)}
            maxLength={field.maxLength}
            autoComplete="new-password"
            // Mantine marks its inner input data-invalid only; say it as the other inputs do.
            aria-invalid={!!error || undefined}
          />
        )
      }
      if (format === 'multiline' && !compact) {
        return (
          <Textarea
            {...common}
            value={(value as string) ?? ''}
            onChange={(e) => onChange(e.currentTarget.value)}
            maxLength={field.maxLength}
            autosize
            minRows={2}
            maxRows={8}
          />
        )
      }
      return (
        <TextInput
          {...common}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.currentTarget.value)}
          maxLength={field.maxLength}
        />
      )
    case 'json':
      return (
        <Textarea
          {...common}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.currentTarget.value)}
          autosize
          minRows={2}
          maxRows={8}
          styles={{ input: { fontFamily: 'var(--mantine-font-family-monospace)' } }}
          spellCheck={false}
        />
      )
    case 'integer':
    case 'decimal':
      return (
        <TextInput
          {...common}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.currentTarget.value)}
          inputMode={field.type === 'integer' ? 'numeric' : 'decimal'}
          rightSection={format === 'percent' ? '%' : undefined}
          styles={{ input: { textAlign: 'right' } }}
        />
      )
    case 'date':
    case 'timestamp':
      return (
        <DateField
          {...common}
          withTime={field.type === 'timestamp'}
          value={(value as string) ?? ''}
          onChange={onChange}
        />
      )
    default:
      return (
        <TextInput
          {...common}
          value={value == null ? '' : String(value)}
          onChange={(e) => onChange(e.currentTarget.value)}
          placeholder={filled ?? t('value')}
        />
      )
  }
}
