import type { JobType, Schedule } from '../../api/screenTypes'
import { toWire, type FormValues } from '../../record/values'
import { isShown, type FieldMap } from '../screenForm'

/** The scheduler's own: a schedule's timing as listed, its preview body, a job's defaults. */

/** What a schedule's timing reads as in a list: the value of whichever timing field shows for it. */
export function timing(fields: FieldMap, s: Schedule): string {
  const row = s as unknown as Record<string, unknown>
  const shown = ['cronExpression', 'interval']
    .map((name) => fields[name])
    .find((f) => f && isShown(f, row))
  return shown ? String(row[shown.name] ?? '') : ''
}

/** The body of POST /scheduler/preview (API_GUIDE section 7). */
const PREVIEW = ['scheduleType', 'cronExpression', 'interval', 'timeZone', 'startAt', 'endAt']

/** The timing as typed, to preview. Null while its type or expression is missing. */
export function previewBody(
  fields: FieldMap,
  values: FormValues,
  count: number
): Record<string, unknown> | null {
  const body: Record<string, unknown> = { count }
  for (const name of PREVIEW) {
    const f = fields[name]
    if (!f || !isShown(f, values)) continue
    const w = toWire(f, values[name])
    if (w !== null) body[name] = w
  }
  if (!body.scheduleType) return null
  // The expression of the chosen type (the one shown) must be there too.
  return body.cronExpression != null || body.interval != null ? body : null
}

/**
 * A new schedule's job picked: its default timing (the job type's, from the
 * server) fills the timing fields still empty, and its name an empty name.
 */
export function withJobDefaults(values: FormValues, job: JobType | undefined): FormValues {
  const d = job?.defaultSchedule
  if (!d) return values
  const next = { ...values }
  const empty = (name: string): boolean => next[name] == null || next[name] === ''
  if (empty('name')) next.name = d.name
  if (empty('scheduleType') && empty('cronExpression') && empty('interval')) {
    next.scheduleType = d.type
    if (d.type === 'CRON') next.cronExpression = d.expression
    else next.interval = d.expression
  }
  if (empty('timeZone')) next.timeZone = d.timeZone
  return next
}
