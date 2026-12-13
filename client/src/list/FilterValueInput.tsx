import { MultiSelect, Select, TagsInput, TextInput } from '@mantine/core'
import { useState } from 'react'
import type { MetaField } from '../api/types'
import { DateField } from '../fields/DateField'
import { ReferencePicker } from '../fields/ReferencePicker'
import { formatValue } from '../platform/format'
import { instantToWallInput, todayInZone } from '../platform/timeZone'
import { useLanguage } from '../platform/meta'
import { useText } from '../platform/useText'
import { parseScalar, type FilterChoice } from './filters'

/** A filter's value as the server reads it, and as the filter pill shows it. */
export interface FilterValue {
  value: unknown
  display: string
}

interface Props {
  field: MetaField
  choice: FilterChoice
  /** The value it starts with: a filter being edited. */
  initial?: unknown
  /** null: nothing valid entered yet. */
  onChange: (value: FilterValue | null) => void
}

/** A stored value as the input holds it (an instant: wall time in the user's zone). */
function rawOf(field: MetaField, value: unknown): string {
  if (value === undefined || value === null || Array.isArray(value)) return ''
  if (field.type === 'timestamp' && typeof value === 'string') {
    return Number.isNaN(new Date(value).getTime()) ? '' : instantToWallInput(value)
  }
  return String(value)
}

/** The value editor for one field and operator. Remount it (key) when either changes. */
export function FilterValueInput({
  field,
  choice,
  initial,
  onChange
}: Props): React.JSX.Element | null {
  const t = useText()
  const language = useLanguage()
  const [raw, setRaw] = useState(() => rawOf(field, initial))
  const list = Array.isArray(initial) ? initial.map(String) : undefined
  const one =
    initial === undefined || initial === null || Array.isArray(initial)
      ? undefined
      : String(initial)
  const [invalid, setInvalid] = useState(false)
  const label = t('value')
  const show = (value: unknown): string => formatValue(field, value, undefined, language)

  if (choice === 'isEmpty' || choice === 'isNotEmpty') return null

  if (choice === 'in') {
    if (field.type === 'enum') {
      return (
        <MultiSelect
          label={label}
          defaultValue={list}
          data={(field.values ?? []).map((v) => ({ value: v.value, label: v.label }))}
          onChange={(values) =>
            onChange(values.length ? { value: values, display: values.map(show).join(', ') } : null)
          }
          comboboxProps={{ withinPortal: false }}
        />
      )
    }
    return (
      <TagsInput
        label={label}
        defaultValue={list}
        description={t('valuesHint')}
        maxTags={100}
        error={invalid ? t('invalidValue') : undefined}
        onChange={(tags) => {
          const values = tags.map((tag) => parseScalar(field, tag))
          const bad = values.some((v) => v === undefined)
          setInvalid(bad)
          onChange(
            !bad && values.length ? { value: values, display: values.map(show).join(', ') } : null
          )
        }}
      />
    )
  }

  switch (field.type) {
    case 'enum':
      return (
        <Select
          label={label}
          defaultValue={one}
          data={(field.values ?? []).map((v) => ({ value: v.value, label: v.label }))}
          onChange={(v) => onChange(v == null ? null : { value: v, display: show(v) })}
          comboboxProps={{ withinPortal: false }}
        />
      )
    case 'boolean':
      return (
        <Select
          label={label}
          defaultValue={one}
          data={[
            { value: 'true', label: t('yes') },
            { value: 'false', label: t('no') }
          ]}
          onChange={(v) =>
            onChange(v == null ? null : { value: v === 'true', display: show(v === 'true') })
          }
          comboboxProps={{ withinPortal: false }}
        />
      )
    case 'reference':
      return (
        <ReferencePicker
          label={label}
          resource={field.ref!}
          value={raw === '' ? null : Number(raw)}
          onChange={(id, ref) => {
            setRaw(id == null ? '' : String(id))
            onChange(id == null ? null : { value: id, display: ref?.title ?? String(id) })
          }}
          comboboxProps={{ withinPortal: false }}
        />
      )
    case 'date':
    case 'timestamp':
      return (
        <DateField
          label={label}
          withTime={field.type === 'timestamp'}
          // As a typed filter reads it: the calendar's today, not the work date.
          today={todayInZone()}
          value={raw}
          error={invalid ? t('invalidValue') : undefined}
          onChange={(next) => {
            setRaw(next)
            const value = parseScalar(field, next)
            setInvalid(next.trim() !== '' && value === undefined)
            onChange(value === undefined ? null : { value, display: show(value) })
          }}
        />
      )
    default: {
      return (
        <TextInput
          label={label}
          inputMode={
            field.type === 'integer' ? 'numeric' : field.type === 'decimal' ? 'decimal' : undefined
          }
          maxLength={field.maxLength}
          value={raw}
          error={invalid ? t('invalidValue') : undefined}
          onChange={(e) => {
            const next = e.currentTarget.value
            setRaw(next)
            const value = parseScalar(field, next)
            setInvalid(next.trim() !== '' && value === undefined)
            onChange(value === undefined ? null : { value, display: show(value) })
          }}
        />
      )
    }
  }
}
