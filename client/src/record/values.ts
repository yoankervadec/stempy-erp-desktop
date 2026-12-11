import type {
  FieldError,
  LayoutCollection,
  MetaField,
  MetaParam,
  MetaResource,
  RecordMeta,
  Row
} from '../api/types'
import { isLocked, isNewRecordMeta, SERVER_MANAGED_FIELDS } from '../api/types'
import { instantToWallInput, wallInputToInstant } from '../platform/timeZone'

/**
 * Form values hold what the inputs edit, not the wire values:
 * strings for text, numbers, decimals and dates (so a half-typed "1," stays as
 * typed), "YYYY-MM-DDTHH:mm" in the user's time zone for instants, booleans, enum constants and
 * reference ids as they are. toWire turns them back for the server.
 */
export type FormValues = Record<string, unknown>

/** A document line in the form: its stored id (none when added) and a stable key for React. */
export interface FormLine extends FormValues {
  id?: number
  _key: string
}

type Typed = MetaField | MetaParam

/**
 * A stored decimal as the input shows it: zeros past the field's scale dropped
 * ("15.000000" at scale 2 is "15.00"; percentages are stored with 6 decimals).
 * Only zeros: a value with more significant digits is shown whole.
 */
export function trimDecimal(s: string, scale: number | undefined): string {
  if (scale === undefined) return s
  const m = /^(-?\d+)\.(\d*?)(0*)$/.exec(s)
  if (!m || m[2].length > scale) return m ? `${m[1]}.${m[2]}` : s
  const frac = (m[2] + m[3]).slice(0, scale)
  return frac === '' ? m[1] : `${m[1]}.${frac}`
}

export function toInput(f: Typed, wire: unknown): unknown {
  switch (f.type) {
    case 'decimal':
      return wire === null || wire === undefined ? '' : trimDecimal(String(wire), f.scale)
    case 'string':
    case 'integer':
    case 'date':
      return wire === null || wire === undefined ? '' : String(wire)
    case 'timestamp':
      return typeof wire === 'string' ? instantToWallInput(wire) : ''
    case 'json':
      // Edited as text: indented, so a long object reads line by line.
      return wire === null || wire === undefined ? '' : JSON.stringify(wire, null, 2)
    default:
      return wire ?? null
  }
}

/**
 * What the server gets. Text the input can't make sense of is sent as typed:
 * the server answers with a field error (INVALID_VALUE) on that field, so the
 * client doesn't duplicate its checks.
 */
export function toWire(f: Typed, input: unknown): unknown {
  if (input === undefined || input === null) return null
  switch (f.type) {
    case 'string':
      return input === '' ? null : input
    case 'integer': {
      const s = String(input).trim()
      if (s === '') return null
      return /^-?\d+$/.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : s
    }
    case 'decimal': {
      const s = String(input).trim()
      return s === '' ? null : s.replace(',', '.')
    }
    case 'date': {
      const s = String(input).trim()
      return s === '' ? null : s
    }
    case 'timestamp': {
      const s = String(input).trim()
      if (s === '') return null
      return wallInputToInstant(s) ?? s
    }
    case 'json': {
      const s = String(input).trim()
      if (s === '') return null
      try {
        return JSON.parse(s)
      } catch {
        // Not JSON: sent as typed, the server says what is wrong with it.
        return s
      }
    }
    default:
      return input
  }
}

/**
 * A decimal string in one spelling: no leading zeros, no trailing ones, so
 * "15.00" (the form, at the field's scale) and "15.000000" (stored) are one value.
 * Text that isn't a decimal is left as it is.
 */
function canonicalDecimal(s: string): string {
  const m = /^(-?)0*(\d+?)(?:\.(\d*?)0*)?$/.exec(s.trim())
  if (!m) return s
  const [, sign, int, frac] = m
  const out = frac ? `${int}.${frac}` : int
  return out === '0' ? out : sign + out
}

/** Whether a field's value as sent equals the stored one: decimals by value, the rest as JSON. */
function same(f: Typed, a: unknown, b: unknown): boolean {
  if (f.type === 'decimal' && a != null && b != null) {
    return canonicalDecimal(String(a)) === canonicalDecimal(String(b))
  }
  return sameJson(a, b)
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

let lineKey = 0
export function newLineKey(): string {
  return `l${++lineKey}`
}

/** Collections whose lines come inside the record (documents). */
export function inlineCollections(resource: MetaResource): LayoutCollection[] {
  return resource.layout.collections.filter((c) => c.source === null)
}

function fieldByName(resource: MetaResource, name: string): MetaField | undefined {
  return resource.fields.find((f) => f.name === name)
}

/**
 * Whether a header field is shown, and sent, with these form values: always,
 * unless its `visibleWhen` names a field whose value is not one of its values.
 */
export function isShown(resource: MetaResource, f: MetaField, values: FormValues): boolean {
  const when = f.visibleWhen
  if (!when) return true
  const control = fieldByName(resource, when.field)
  const value = control ? toWire(control, values[when.field]) : values[when.field]
  return when.values.some((v) => sameJson(v, value))
}

/** The header fields the form shows: every section's fields, in order. */
export function sectionFields(resource: MetaResource): MetaField[] {
  const out: MetaField[] = []
  for (const section of resource.layout.sections) {
    for (const name of section.fields) {
      const f = fieldByName(resource, name)
      if (f && !out.includes(f)) out.push(f)
    }
  }
  return out
}

/** The form's values from a record as the server sent it. */
export function toFormValues(resource: MetaResource, row: Row): FormValues {
  const values: FormValues = {}
  for (const f of sectionFields(resource)) values[f.name] = toInput(f, row[f.name])
  for (const c of inlineCollections(resource)) {
    const lines = (row[c.name] as Row[] | undefined) ?? []
    values[c.name] = lines.map((line) => lineToForm(c, line))
  }
  return values
}

export function lineToForm(c: LayoutCollection, line: Row): FormLine {
  const out: FormLine = { _key: newLineKey() }
  if (typeof line.id === 'number') out.id = line.id
  for (const col of c.columns) out[col.name] = toInput(col, line[col.name])
  return out
}

/** Whether the record is new (from GET /new) rather than stored. */
export function isNew(row: Row): boolean {
  return isNewRecordMeta(row._meta)
}

function recordMeta(row: Row): RecordMeta | undefined {
  return isNewRecordMeta(row._meta) ? undefined : row._meta
}

/** May the user edit this header field now: permissions, the record's state, the field's access. */
export function canEditField(row: Row, f: MetaField): boolean {
  if ((SERVER_MANAGED_FIELDS as readonly string[]).includes(f.name)) return false
  if (isNew(row)) return f.writable.create
  const meta = recordMeta(row)
  return f.writable.update && !!meta?.can.update && !isLocked(meta, f.name)
}

/** May the user change this collection's lines now. */
export function canEditCollection(row: Row, c: LayoutCollection): boolean {
  if (!c.editable) return false
  if (isNew(row)) return true
  const meta = recordMeta(row)
  return !!meta?.can.update && !isLocked(meta, c.name)
}

export function canEditColumn(row: Row, c: LayoutCollection, col: MetaField): boolean {
  if (!canEditCollection(row, c)) return false
  if ((SERVER_MANAGED_FIELDS as readonly string[]).includes(col.name)) return false
  return isNew(row) ? col.writable.create : col.writable.update
}

/** A line added here and never typed in: no id, every value empty. */
export function isEmptyLine(c: LayoutCollection, line: FormLine | undefined): boolean {
  return !!line && line.id == null && c.columns.every((col) => toWire(col, line[col.name]) === null)
}

/**
 * Each editable line as sent: existing ones with their id and changed columns, new
 * ones whole. Empty new lines at the end (Down on the last line adds one) are left
 * out: nothing was asked for there. Only at the end, so the lines' positions, which
 * the server's errors name ("lines[2]"), stay those of the form.
 */
function linesBody(
  row: Row,
  c: LayoutCollection,
  stored: Row[],
  allLines: FormLine[]
): { body: Record<string, unknown>[]; changed: boolean } {
  let end = allLines.length
  while (end > 0 && isEmptyLine(c, allLines[end - 1])) end--
  const lines = allLines.slice(0, end)
  let changed = lines.length !== stored.length
  const body = lines.map((line, index) => {
    const before = line.id == null ? undefined : stored.find((s) => s.id === line.id)
    if (!before) {
      changed = true
      const out: Record<string, unknown> = {}
      for (const col of c.columns) {
        if (!col.writable.create) continue
        const w = toWire(col, line[col.name])
        if (w !== null) out[col.name] = w
      }
      return out
    }
    if (stored[index]?.id !== line.id) changed = true
    const out: Record<string, unknown> = { id: line.id }
    for (const col of c.columns) {
      if (!canEditColumn(row, c, col)) continue
      const w = toWire(col, line[col.name])
      if (!same(col, w, before[col.name])) {
        out[col.name] = w
        changed = true
      }
    }
    return out
  })
  return { body, changed }
}

/**
 * The body of a create (POST): every writable field that has a value, and
 * each editable collection's lines. Empty fields are left out, so the server
 * applies its own defaults (and reports REQUIRED where one is missing).
 */
export function createBody(
  resource: MetaResource,
  row: Row,
  values: FormValues
): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  for (const f of sectionFields(resource)) {
    if (!canEditField(row, f) || !isShown(resource, f, values)) continue
    const w = toWire(f, values[f.name])
    if (w !== null) body[f.name] = w
  }
  for (const c of inlineCollections(resource)) {
    if (!canEditCollection(row, c)) continue
    body[c.name] = linesBody(row, c, [], (values[c.name] as FormLine[]) ?? []).body
  }
  return body
}

/**
 * The body of an update (PATCH): the version last read and only what changed.
 * A collection is sent whole (every line, by id) when any of its lines changed,
 * was added or removed; otherwise it is left out and keeps its lines.
 */
export function patchBody(
  resource: MetaResource,
  row: Row,
  values: FormValues
): { body: Record<string, unknown>; changed: boolean } {
  const body: Record<string, unknown> = {}
  if (resource.versionField) body[resource.versionField] = row[resource.versionField]
  let changed = false
  for (const f of sectionFields(resource)) {
    // Hidden by visibleWhen: left out, the server clears it when its condition goes.
    if (!canEditField(row, f) || !isShown(resource, f, values)) continue
    const w = toWire(f, values[f.name])
    if (!same(f, w, row[f.name])) {
      body[f.name] = w
      changed = true
    }
  }
  for (const c of inlineCollections(resource)) {
    if (!canEditCollection(row, c)) continue
    const stored = (row[c.name] as Row[] | undefined) ?? []
    const lines = linesBody(row, c, stored, (values[c.name] as FormLine[]) ?? [])
    if (lines.changed) {
      body[c.name] = lines.body
      changed = true
    }
  }
  return { body, changed }
}

/** "lines[2].quantity" (the server's path) as a form path: "lines.2.quantity". */
export function formPath(serverPath: string): string {
  return serverPath.replace(/\[(\d+)\]/g, '.$1')
}

/**
 * Field errors sorted by where they show: on a header input or a line cell (by
 * form path), or with no input to show them on (NO_LINES, a field the form lacks).
 */
export function placeErrors(
  resource: MetaResource,
  errors: FieldError[]
): { byPath: Map<string, FieldError>; unplaced: FieldError[] } {
  const headerFields = sectionFields(resource)
  const inline = inlineCollections(resource)
  const byPath = new Map<string, FieldError>()
  const unplaced: FieldError[] = []
  for (const fe of errors) {
    const path = formPath(fe.field)
    const top = path.split('.')[0]
    const onForm =
      headerFields.some((f) => f.name === path) ||
      (inline.some((c) => c.name === top) && path.includes('.'))
    if (onForm && !byPath.has(path)) byPath.set(path, fe)
    else if (!onForm) unplaced.push(fe)
  }
  return { byPath, unplaced }
}

/**
 * The exact sum of decimal strings, for a collection's footer: no float
 * arithmetic, so "0.10" + "0.20" is "0.30". Values that aren't decimals are skipped.
 */
export function sumDecimals(values: unknown[]): string | null {
  const parsed: { int: bigint; scale: number }[] = []
  for (const v of values) {
    if (v === null || v === undefined || v === '') continue
    const s = String(v).trim().replace(',', '.')
    const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s)
    if (!m) continue
    const frac = m[3] ?? ''
    parsed.push({ int: BigInt(`${m[1]}${m[2]}${frac}`), scale: frac.length })
  }
  if (parsed.length === 0) return null
  const scale = Math.max(...parsed.map((p) => p.scale))
  let total = 0n
  for (const p of parsed) total += p.int * 10n ** BigInt(scale - p.scale)
  const negative = total < 0n
  const digits = (negative ? -total : total).toString().padStart(scale + 1, '0')
  const whole = digits.slice(0, digits.length - scale)
  const frac = digits.slice(digits.length - scale)
  return `${negative ? '-' : ''}${whole}${scale > 0 ? `.${frac}` : ''}`
}
