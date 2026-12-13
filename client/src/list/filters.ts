import type { FilterNode, MetaField, MetaResource, OperatorName } from '../api/types'
import { parseDate, parseDateTime } from '../platform/dateFormat'
import { instantToWallInput, todayInZone, wallInputToInstant } from '../platform/timeZone'
import type { TextKey } from '../platform/i18n'
import { compileExpression, type FilterContext, type Plan } from './filterExpression'

/** The server's limit on conditions in one QUERY (API_GUIDE section 6). */
export const MAX_FILTERS = 20

/**
 * The operator as the user picks it. isNull is split in two, since its value
 * (true / false) is the whole meaning: "is empty", "is not empty".
 */
export type FilterChoice = Exclude<OperatorName, 'isNull'> | 'isEmpty' | 'isNotEmpty'

/**
 * One applied condition, with the text to show for its value. "expression": a
 * filter typed as text (filterExpression.ts); its value is that text.
 */
export interface AppliedFilter {
  id: string
  field: string
  choice: FilterChoice | 'expression'
  value: unknown
  display: string
}

/** A filter written as text, as the advanced mode shows and edits it. */
export function expressionFilter(id: string, field: string, text: string): AppliedFilter {
  return { id, field, choice: 'expression', value: text, display: text }
}

/** What the user may pick for a field: the server's operators, minus what has no editor yet. */
export function filterChoices(field: MetaField): FilterChoice[] {
  const ops = field.operators ?? []
  const out: FilterChoice[] = []
  for (const op of ops) {
    if (op === 'isNull') continue
    // A reference's "in" needs a multi-record picker; not built yet.
    if (op === 'in' && field.type === 'reference') continue
    out.push(op)
  }
  if (ops.includes('isNull')) out.push('isEmpty', 'isNotEmpty')
  return out
}

/** The fields a filter can be put on: the server marks them, and an operator must have an editor. */
export function filterableFields(resource: MetaResource): MetaField[] {
  return resource.fields.filter((f) => f.filterable && filterChoices(f).length > 0)
}

const CHOICE_LABELS: Record<FilterChoice, TextKey> = {
  equals: 'op.equals',
  notEquals: 'op.notEquals',
  greaterThan: 'op.greaterThan',
  greaterThanOrEquals: 'op.greaterThanOrEquals',
  lessThan: 'op.lessThan',
  lessThanOrEquals: 'op.lessThanOrEquals',
  in: 'op.in',
  contains: 'op.contains',
  startsWith: 'op.startsWith',
  like: 'op.like',
  isEmpty: 'op.isEmpty',
  isNotEmpty: 'op.isNotEmpty'
}

/** Dates and times read better as before / after. */
const TEMPORAL_LABELS: Partial<Record<FilterChoice, TextKey>> = {
  greaterThan: 'op.date.greaterThan',
  greaterThanOrEquals: 'op.date.greaterThanOrEquals',
  lessThan: 'op.date.lessThan',
  lessThanOrEquals: 'op.date.lessThanOrEquals'
}

export function choiceLabelKey(field: MetaField, choice: FilterChoice): TextKey {
  const temporal = field.type === 'date' || field.type === 'timestamp'
  return (temporal && TEMPORAL_LABELS[choice]) || CHOICE_LABELS[choice]
}

/** The operator a new filter starts with: "contains" for text when offered, else the first. */
export function defaultChoice(field: MetaField): FilterChoice | null {
  const choices = filterChoices(field)
  if (field.type === 'string' && choices.includes('contains')) return 'contains'
  return choices[0] ?? null
}

/** Whether the choice needs a value from the user. */
export function needsValue(choice: FilterChoice): boolean {
  return choice !== 'isEmpty' && choice !== 'isNotEmpty'
}

function toCondition(f: AppliedFilter & { choice: FilterChoice }): FilterNode {
  if (f.choice === 'isEmpty') return { field: f.field, op: 'isNull', value: true }
  if (f.choice === 'isNotEmpty') return { field: f.field, op: 'isNull', value: false }
  return { field: f.field, op: f.choice, value: f.value }
}

/**
 * The QUERY "where", every filter holding, before its lookups (a reference typed
 * by its title). Throws a FilterError for an expression that cannot be read.
 */
export function toPlan(
  resource: MetaResource,
  filters: AppliedFilter[],
  ctx: FilterContext
): Plan | undefined {
  const parts: Plan[] = []
  for (const f of filters) {
    if (f.choice !== 'expression') {
      parts.push(toCondition(f as AppliedFilter & { choice: FilterChoice }))
      continue
    }
    const field = resource.fields.find((x) => x.name === f.field)
    if (!field) continue
    const plan = compileExpression(field, String(f.value ?? ''), ctx)
    if (plan) parts.push(plan)
  }
  if (parts.length === 0) return undefined
  return parts.length === 1 ? parts[0] : { and: parts }
}

/** Characters that mean something in an expression: a value holding one is quoted. */
const SPECIAL = /[|&()*?'@<>=]|\.\.|^\s|\s$/

function quoted(text: string): string {
  return SPECIAL.test(text) || text === '' ? `'${text.replaceAll("'", "''")}'` : text
}

/** A timestamp as "YYYY-MM-DD HH:MM" in the user's zone, which the expression reads back. */
function localMinute(iso: string): string {
  return instantToWallInput(iso).replace('T', ' ')
}

/** A "like" pattern as typed text: its wildcards as they are, escaped characters quoted. */
function likeExpression(pattern: string): string {
  let out = ''
  let literal = ''
  const flush = (): void => {
    if (literal) out += quoted(literal)
    literal = ''
  }
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]
    if (ch === '\\' && i + 1 < pattern.length) literal += pattern[++i]
    else if (ch === '*' || ch === '?') {
      flush()
      out += ch
    } else literal += ch
  }
  flush()
  return out
}

/**
 * A filter as the text the advanced mode shows: a guided filter written as an
 * expression meaning the same. A reference is named by its title (as shown),
 * an enum by its label.
 */
export function toExpression(field: MetaField, f: AppliedFilter): string {
  if (f.choice === 'expression') return String(f.value ?? '')
  const one = (v: unknown, shown?: string): string => {
    if (field.type === 'reference' || field.type === 'boolean') return quoted(shown ?? String(v))
    if (field.type === 'enum') {
      return quoted(field.values?.find((e) => e.value === v)?.label ?? String(v))
    }
    if (field.type === 'timestamp' && typeof v === 'string') return localMinute(v)
    return quoted(String(v))
  }
  const v = f.value
  switch (f.choice) {
    case 'isEmpty':
      return "''"
    case 'isNotEmpty':
      return "<>''"
    case 'equals':
      return one(v, f.display)
    case 'notEquals':
      return `<>${one(v, f.display)}`
    case 'greaterThan':
      return `>${one(v, f.display)}`
    case 'greaterThanOrEquals':
      return `>=${one(v, f.display)}`
    case 'lessThan':
      return `<${one(v, f.display)}`
    case 'lessThanOrEquals':
      return `<=${one(v, f.display)}`
    case 'in': {
      const values = Array.isArray(v) ? v : []
      const shown = f.display.split(', ')
      return values
        .map((x, i) => one(x, values.length === shown.length ? shown[i] : undefined))
        .join('|')
    }
    case 'contains':
      return `*${quoted(String(v))}*`
    case 'startsWith':
      return `${quoted(String(v))}*`
    case 'like':
      return likeExpression(String(v))
  }
}

/**
 * A typed value from what the user typed, as the server reads it:
 * integers as numbers, decimals as strings, dates as YYYY-MM-DD, instants in
 * UTC with whole seconds. undefined: not a valid value (yet).
 */
export function parseScalar(field: MetaField, raw: string): unknown {
  const s = raw.trim()
  if (s === '') return undefined
  switch (field.type) {
    case 'integer':
    case 'reference': {
      if (!/^-?\d+$/.test(s)) return undefined
      const n = Number(s)
      return Number.isSafeInteger(n) ? n : undefined
    }
    case 'decimal': {
      const d = s.replace(',', '.')
      return /^-?\d+(\.\d+)?$/.test(d) ? d : undefined
    }
    case 'date':
      // As a date field reads it: the user's date format, `t`, `15`.
      return parseDate(s, todayInZone()) ?? undefined
    case 'timestamp': {
      // Wall time in the user's zone (`<date> HH:mm`), sent as a UTC instant.
      const wall = parseDateTime(s, todayInZone())
      return (wall && wallInputToInstant(wall)) ?? undefined
    }
    default:
      return s
  }
}
