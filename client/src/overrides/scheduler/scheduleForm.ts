import type {
  EnumValue,
  FieldTypeName,
  JobType,
  MetaField,
  MetaScreen,
  Schedule,
  ScheduleRun
} from '../../api/types'
import { toInput, toWire, type FormValues } from '../../record/values'

/**
 * The schedule card's fields (API_GUIDE section 7). The scheduler is a screen,
 * not a resource, so /meta gives no field list: the types are the API's, every
 * label is the screen's (`texts`, by API name) and every value list its
 * (`values`). Described as MetaFields, the generic inputs edit them.
 */
const SPEC: { name: string; type: FieldTypeName; values?: string; update?: false }[] = [
  { name: 'name', type: 'string' },
  { name: 'description', type: 'string' },
  { name: 'jobKey', type: 'enum', values: 'job' },
  // Fixed once created.
  { name: 'scope', type: 'enum', values: 'scope', update: false },
  { name: 'isEnabled', type: 'boolean' },
  { name: 'scheduleType', type: 'enum', values: 'scheduleType' },
  { name: 'cronExpression', type: 'string' },
  { name: 'interval', type: 'string' },
  { name: 'timeZone', type: 'string' },
  { name: 'startAt', type: 'timestamp' },
  { name: 'endAt', type: 'timestamp' },
  { name: 'misfirePolicy', type: 'enum', values: 'misfirePolicy' },
  { name: 'misfireThresholdSeconds', type: 'integer' },
  { name: 'timeoutSeconds', type: 'integer' },
  { name: 'maxRetries', type: 'integer' },
  { name: 'retryBackoffSeconds', type: 'integer' },
  // JSON, edited as text (parametersWire).
  { name: 'parameters', type: 'string' }
]

/** Shown, never sent. */
const READ_ONLY: { name: string; type: FieldTypeName; values?: string }[] = [
  { name: 'nextRunAt', type: 'timestamp' },
  { name: 'lastRunAt', type: 'timestamp' },
  { name: 'lastStatus', type: 'enum', values: 'status' },
  { name: 'retryAttempt', type: 'integer' },
  { name: 'runningOn', type: 'string' },
  { name: 'createdAt', type: 'timestamp' },
  { name: 'updatedAt', type: 'timestamp' }
]

/** A run's fields, for its card. */
const RUN: { name: string; type: FieldTypeName; values?: string }[] = [
  { name: 'trigger', type: 'enum', values: 'trigger' },
  { name: 'status', type: 'enum', values: 'status' },
  { name: 'attempt', type: 'integer' },
  { name: 'scheduledFor', type: 'timestamp' },
  { name: 'createdAt', type: 'timestamp' },
  { name: 'startedAt', type: 'timestamp' },
  { name: 'finishedAt', type: 'timestamp' },
  { name: 'durationMs', type: 'integer' },
  { name: 'instanceId', type: 'string' }
]

function field(
  screen: MetaScreen,
  s: { name: string; type: FieldTypeName; values?: string; update?: false }
): MetaField {
  return {
    name: s.name,
    label: screen.texts[s.name] ?? s.name,
    type: s.type,
    values: s.values ? (screen.values[s.values] ?? []) : undefined,
    format: s.name === 'parameters' || s.name === 'errorDetail' ? 'multiline' : undefined,
    // The server says what is required (REQUIRED); none is marked here.
    required: false,
    unique: false,
    filterable: false,
    sortable: false,
    writable: { create: true, update: s.update !== false }
  }
}

export type FieldMap = Record<string, MetaField>

function toMap(screen: MetaScreen, specs: typeof SPEC): FieldMap {
  return Object.fromEntries(specs.map((s) => [s.name, field(screen, s)]))
}

export function scheduleFields(screen: MetaScreen): FieldMap {
  return toMap(screen, SPEC)
}

export function scheduleInfoFields(screen: MetaScreen): FieldMap {
  return toMap(screen, READ_ONLY)
}

export function runFields(screen: MetaScreen): FieldMap {
  return toMap(screen, RUN)
}

/**
 * What the screen's `can` allows on a schedule of this scope (API_GUIDE section
 * 7): install-wide ones are `system`'s, a company's `manage` and `run`. Only to
 * hide what would be refused; the server checks every call again, with the job
 * type's own permission too.
 */
export function allowedOn(
  screen: MetaScreen,
  scope: string | null,
  what: 'manage' | 'run'
): boolean {
  return scope === 'SYSTEM' ? screen.can.system === true : screen.can[what] === true
}

/** A label from one of the screen's value lists; the code itself when it has none. */
export function valueLabel(list: EnumValue[] | undefined, code: string | null): string {
  if (code === null) return ''
  return list?.find((v) => v.value === code)?.label ?? code
}

/** What a schedule's timing reads as in a list: its cron expression or its interval. */
export function timing(s: Pick<Schedule, 'scheduleType' | 'cronExpression' | 'interval'>): string {
  return (s.scheduleType === 'INTERVAL' ? s.interval : s.cronExpression) ?? ''
}

/** A run that has not ended yet: its status is still to follow. */
export function isRunning(run: Pick<ScheduleRun, 'status'>): boolean {
  return run.status === 'QUEUED' || run.status === 'RUNNING'
}

/** Ended badly: drawn in red. */
export function isFailure(status: string | null): boolean {
  return status === 'FAILED' || status === 'TIMED_OUT' || status === 'ABANDONED'
}

/** The form's values for a stored schedule, or a new one (all empty). */
export function toForm(fields: FieldMap, s: Schedule | null): FormValues {
  const values: FormValues = {}
  for (const f of Object.values(fields)) {
    const wire = s ? (s as unknown as Record<string, unknown>)[f.name] : undefined
    values[f.name] =
      f.name === 'parameters'
        ? wire == null
          ? ''
          : JSON.stringify(wire, null, 2)
        : // A new schedule's box is sent as shown (unticked: false), not left to a default it hides.
          f.type === 'boolean' && s === null
          ? false
          : toInput(f, wire)
  }
  return values
}

/** The parameters as typed: an object, null when empty, or not JSON (sent as is: the server says). */
export function parametersWire(text: unknown): { ok: true; value: unknown } | { ok: false } {
  const s = typeof text === 'string' ? text.trim() : ''
  if (s === '') return { ok: true, value: null }
  try {
    return { ok: true, value: JSON.parse(s) }
  } catch {
    return { ok: false }
  }
}

/**
 * Every field as the server would get it. Only the expression of the chosen
 * type is kept: the other is sent as null (the API's way to switch a
 * schedule from cron to interval).
 */
export function wireValues(fields: FieldMap, values: FormValues): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of Object.values(fields)) {
    if (f.name === 'parameters') {
      const p = parametersWire(values.parameters)
      out.parameters = p.ok ? p.value : values.parameters
    } else {
      out[f.name] = toWire(f, values[f.name])
    }
  }
  if (out.scheduleType === 'CRON') out.interval = null
  if (out.scheduleType === 'INTERVAL') out.cronExpression = null
  return out
}

/** POST: the fields that have a value; the server fills in its defaults. */
export function createBody(fields: FieldMap, values: FormValues): Record<string, unknown> {
  return Object.fromEntries(Object.entries(wireValues(fields, values)).filter(([, v]) => v != null))
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

/** PATCH: the version last read and the fields changed since (null clears one); null when none did. */
export function patchBody(
  fields: FieldMap,
  stored: Schedule,
  values: FormValues
): Record<string, unknown> | null {
  const wire = wireValues(fields, values)
  const row = stored as unknown as Record<string, unknown>
  const body: Record<string, unknown> = {}
  for (const f of Object.values(fields)) {
    if (!f.writable.update) continue
    if (!same(wire[f.name], row[f.name])) body[f.name] = wire[f.name]
  }
  return Object.keys(body).length === 0 ? null : { version: stored.version, ...body }
}

/** POST /scheduler/preview: the timing as typed. Null while there is nothing to preview. */
export function previewBody(
  fields: FieldMap,
  values: FormValues,
  count: number
): Record<string, unknown> | null {
  const w = wireValues(fields, values)
  const expression = w.scheduleType === 'CRON' ? w.cronExpression : w.interval
  if (!w.scheduleType || expression == null) return null
  const body: Record<string, unknown> = { scheduleType: w.scheduleType, count }
  for (const name of ['cronExpression', 'interval', 'timeZone', 'startAt', 'endAt']) {
    if (w[name] != null) body[name] = w[name]
  }
  return body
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
