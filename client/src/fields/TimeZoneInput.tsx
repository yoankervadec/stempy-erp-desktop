import { Select } from '@mantine/core'
import { useMemo } from 'react'
import { timeZones } from '../platform/timeZone'
import { useText } from '../platform/useText'
import { FieldInput, type FieldInputProps } from './FieldInput'

/**
 * A string field holding an IANA time zone, as a searchable list of the regions
 * Chromium knows instead of a text box. The server still checks the value
 * (UNKNOWN_TIME_ZONE); a stored zone not in the list stays choosable.
 */
export function TimeZoneInput(props: FieldInputProps): React.JSX.Element {
  const t = useText()
  const { field, value, onChange, onBlur, readOnly, error, compact, size } = props
  const current = typeof value === 'string' && value !== '' ? value : null
  const data = useMemo(() => {
    const zones = timeZones()
    return current && !zones.includes(current) ? [current, ...zones] : zones
  }, [current])
  if (readOnly) return <FieldInput {...props} />
  return (
    <Select
      label={compact ? undefined : field.label}
      aria-label={field.label}
      placeholder={t('timeZonePick')}
      data={data}
      value={current}
      // The form holds text: an empty one is "no value" (record/values.ts).
      onChange={(v) => onChange(v ?? '')}
      onBlur={onBlur}
      error={error}
      required={field.required}
      searchable
      clearable={!field.required}
      limit={50}
      size={size ?? 'xs'}
    />
  )
}
