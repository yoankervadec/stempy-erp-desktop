import { ApiError } from '../api/client'
import type { EnumValue, FieldError, MetaScreen, RowMeta, ScreenField } from '../api/types'
import { toInput, toWire, type FormValues } from '../record/values'

/**
 * Forms over a screen's records (`fields` in /meta.screens, by group). Labels,
 * types, limits and `writable` (for this user) are the server's; a row's
 * `_meta` says what it allows and what its state freezes.
 */
export type FieldMap = Record<string, ScreenField>

/** A row a screen's routes answer: versioned, with its _meta. */
export interface ScreenRow {
  version: number
  _meta?: RowMeta
}

/** One group of the screen's fields, by name; empty when the server has none. */
export function screenFields(screen: MetaScreen, group: string): FieldMap {
  return Object.fromEntries((screen.fields?.[group] ?? []).map((f) => [f.name, f]))
}

/** Split a group: what a form may write, and what is only shown. */
export function splitFields(all: FieldMap): { form: FieldMap; info: FieldMap } {
  const form: FieldMap = {}
  const info: FieldMap = {}
  for (const f of Object.values(all)) {
    if (f.writable.create || f.writable.update) form[f.name] = f
    else info[f.name] = f
  }
  return { form, info }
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

/** The form's values for a stored row, or a new one (all empty). */
export function toForm(fields: FieldMap, stored: object | null): FormValues {
  const row = (stored ?? {}) as Record<string, unknown>
  const values: FormValues = {}
  for (const f of Object.values(fields)) {
    // A new row's box is sent as shown (unticked: false), not left to a default it hides.
    values[f.name] = f.type === 'boolean' && stored === null ? false : toInput(f, row[f.name])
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
 * null when none did. A field hidden by the change is not sent: the server
 * clears it.
 */
export function patchBody(
  fields: FieldMap,
  stored: ScreenRow,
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

/** The field problems of a refused call, by field name. */
export function fieldErrors(error: unknown): Map<string, FieldError> {
  const errors = error instanceof ApiError ? (error.problem.errors ?? []) : []
  return new Map(errors.map((e) => [e.field, e]))
}
