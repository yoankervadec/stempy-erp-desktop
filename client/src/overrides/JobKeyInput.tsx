import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { callJson } from '../api/client'
import type { JobTypeView } from '../api/types'
import { FieldInput, type FieldInputProps } from '../fields/FieldInput'

/**
 * A schedule's jobKey: the generic enum, narrowed to the job types the
 * request's company may schedule (GET /scheduler/job-types). /meta lists every
 * job type, so names stay known on any schedule; the others are refused on save
 * (NOT_ALLOWED_FOR_JOB). The stored key stays choosable. Until the list comes,
 * or if it fails, every value is offered and the server decides.
 */
export function JobKeyInput(props: FieldInputProps): React.JSX.Element {
  const { field, value, readOnly } = props
  const allowed = useQuery({
    queryKey: ['scheduler-job-types'],
    queryFn: () => callJson<JobTypeView[]>({ method: 'GET', path: '/scheduler/job-types' }),
    enabled: !readOnly,
    staleTime: 5 * 60_000
  })
  const narrowed = useMemo(() => {
    if (readOnly || !allowed.data || !('values' in field) || !field.values) return field
    const keys = new Set(allowed.data.map((j) => j.key))
    return { ...field, values: field.values.filter((v) => keys.has(v.value) || v.value === value) }
  }, [field, allowed.data, readOnly, value])
  return <FieldInput {...props} field={narrowed} />
}
