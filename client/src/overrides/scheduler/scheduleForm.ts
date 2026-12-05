import type { EnumValue, JobType, MetaScreen, Schedule, ScreenField } from '../../api/types'
import { toInput, toWire, type FormValues } from '../../record/values'

/**
 * The scheduler's records as the screen describes them (`fields`, by group:
 * "schedule", "runNow", "run", "jobType"), by field name. Their labels, types,
 * limits and `writable` (for this user) are the server's.
 */
export type FieldMap = Record<string, ScreenField>

export function screenFields(screen: MetaScreen, group: string): FieldMap {
  return Object.fromEntries((screen.fields?.[group] ?? []).map((f) => [f.name, f]))
}

/** Whether a field shows (and is sent) with these values: its `visibleWhen`, if any. */
export function isShown(f: ScreenField, values: Record<string, unknown>): boolean {
  return !f.visibleWhen || f.visibleWhen.values.includes(values[f.visibleWhen.field])
}

/** A label from one of the screen's value lists; the code itself when it has none. */
export function valueLabel(list: EnumValue[] | undefined, code: string | null): string {
  if (code === null) return ''
  return list?.find((v) => v.value === code)?.label ?? code
}

/** What a schedule's timing reads as in a list: the value of whichever timing field shows for it. */
export function timing(fields: FieldMap, s: Schedule): string {
  const row = s as unknown as Record<string, unknown>
  const shown = ['cronExpression', 'interval']
    .map((name) => fields[name])
    .find((f) => f && isShown(f, row))
  return shown ? String(row[shown.name] ?? '') : ''
}

/** The form's values for a stored schedule, or a new one (all empty). */
export function toForm(fields: FieldMap, s: Schedule | null): FormValues {
  const row = (s ?? {}) as Record<string, unknown>
  const values: FormValues = {}
  for (const f of Object.values(fields)) {
    // A new schedule's box is sent as shown (unticked: false), not left to a default it hides.
    values[f.name] = f.type === 'boolean' && s === null ? false : toInput(f, row[f.name])
  }
  return values
}

/** The fields a form may send now: writable for this user, shown, not frozen by the row's state. */
function sendable(
  fields: FieldMap,
  values: FormValues,
  when: 'create' | 'update',
  locked: string[] = []
): ScreenField[] {
  return Object.values(fields).filter(
    (f) => f.writable[when] && isShown(f, values) && !locked.includes(f.name)
  )
}

/** POST: the fields that have a value; the server fills in its defaults. */
export function createBody(fields: FieldMap, values: FormValues): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  for (const f of sendable(fields, values, 'create')) {
    const w = toWire(f, values[f.name])
    if (w !== null) body[f.name] = w
  }
  return body
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

/**
 * PATCH: the version last read and the fields changed since (null clears one);
 * null when none did. A field hidden by the change (a cron expression once the
 * type is an interval) is not sent: the server clears it.
 */
export function patchBody(
  fields: FieldMap,
  stored: Schedule,
  values: FormValues
): Record<string, unknown> | null {
  const row = stored as unknown as Record<string, unknown>
  const body: Record<string, unknown> = {}
  for (const f of sendable(fields, values, 'update', stored._meta?.locked)) {
    const w = toWire(f, values[f.name])
    if (!same(w, row[f.name])) body[f.name] = w
  }
  return Object.keys(body).length === 0 ? null : { version: stored.version, ...body }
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
