import type { FilterNode, MetaField, MetaResource, OperatorName } from '../api/types'
import type { TextKey } from '../platform/i18n'
import { pastedNumber } from '../record/linePaste'

/**
 * Filters typed as text, as in NAV / Business Central: one expression per field,
 * read here and turned into the server's QUERY conditions (API_GUIDE section 6).
 *
 *   C001|C002        either one           <>C001         anything but
 *   10..20           from 10 to 20        ..20 / 10..    up to / from
 *   >10  >=10  <10  <=10                  comparisons
 *   *bolt*  bolt*    contains / starts with (case is ignored)
 *   w*od  *ood  wo?d   anywhere: sent as "like", once the server offers it
 *   ''  <>''         empty / not empty     'a|b'          quoted: taken as typed
 *   a&b  (a|b)&c     and, grouping
 *   t  t-7  t+1m     today, days / weeks / months / years from today
 *   cw  cm  cy       this week / month / year (a date range)
 *   2026-12  2026    a whole month / year     15  12-24    a day this month / year
 *
 * Kept as text in saved views: "t" means the day the list is asked for.
 * A reference is filtered by its target's title (a customer number): the
 * target's matching rows are looked up first, then the list asks for those ids.
 */

/** A problem in what was typed, named by a client text. */
export class FilterError extends Error {
  constructor(
    readonly key: TextKey,
    readonly params: Record<string, string | number> = {}
  ) {
    super(key)
    this.name = 'FilterError'
  }
}

// ---------------------------------------------------------------------------
// Reading the text

/** Part of a value: typed as is ('quoted'), or open to wildcards and date words. */
interface Part {
  text: string
  quoted: boolean
}

type Comparison = '=' | '<>' | '<' | '<=' | '>' | '>='

type Token =
  { t: 'or' | 'and' | '(' | ')' | '..' } | { t: 'op'; op: Comparison } | { t: 'lit'; parts: Part[] }

export type Term =
  | { kind: 'or' | 'and'; items: Term[] }
  | { kind: 'value'; op: Comparison; value: Part[] }
  | { kind: 'range'; from: Part[] | null; to: Part[] | null }

const OPERATORS: Comparison[] = ['<>', '<=', '>=', '<', '>', '=']

/** A value's text, whatever was quoted. */
export function partsText(parts: Part[]): string {
  return parts.map((p) => p.text).join('')
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let parts: Part[] | null = null
  const add = (text: string, quoted: boolean): void => {
    parts ??= []
    const last = parts[parts.length - 1]
    if (last && last.quoted === quoted) last.text += text
    else parts.push({ text, quoted })
  }
  const flush = (): void => {
    if (!parts) return
    // Spaces around a value are not part of it (inside quotes they are).
    const first = parts[0]
    if (!first.quoted) first.text = first.text.trimStart()
    const last = parts[parts.length - 1]
    if (!last.quoted) last.text = last.text.trimEnd()
    const kept = parts.filter((p) => p.quoted || p.text !== '')
    if (kept.length > 0) tokens.push({ t: 'lit', parts: kept })
    parts = null
  }
  const blank = (): boolean => !parts || parts.every((p) => !p.quoted && p.text.trim() === '')

  let i = 0
  while (i < source.length) {
    const c = source[i]
    if (c === "'") {
      // Up to the closing quote; '' inside is one quote.
      let text = ''
      let j = i + 1
      for (;;) {
        if (j >= source.length) throw new FilterError('filterSyntax', { text: source })
        if (source[j] === "'" && source[j + 1] === "'") {
          text += "'"
          j += 2
        } else if (source[j] === "'") {
          break
        } else {
          text += source[j++]
        }
      }
      add(text, true)
      i = j + 1
    } else if (c === '|' || c === '&' || c === '(' || c === ')') {
      flush()
      tokens.push({ t: c === '|' ? 'or' : c === '&' ? 'and' : c })
      i++
    } else if (source.startsWith('..', i)) {
      flush()
      tokens.push({ t: '..' })
      i += 2
    } else {
      // A comparison only opens a value.
      const op = blank() && OPERATORS.find((o) => source.startsWith(o, i))
      const previous = tokens[tokens.length - 1]
      if (op && previous?.t !== 'op') {
        parts = null
        tokens.push({ t: 'op', op })
        i += op.length
      } else {
        add(c, false)
        i++
      }
    }
  }
  flush()
  return tokens
}

/** The expression as a tree; null when the text is blank. */
export function parseExpression(source: string): Term | null {
  if (source.trim() === '') return null
  const tokens = tokenize(source)
  let pos = 0
  const peek = (): Token | undefined => tokens[pos]
  const fail = (): never => {
    throw new FilterError('filterSyntax', { text: source.trim() })
  }

  const parseOr = (): Term => {
    const items = [parseAnd()]
    while (peek()?.t === 'or') {
      pos++
      items.push(parseAnd())
    }
    return items.length === 1 ? items[0] : { kind: 'or', items }
  }
  const parseAnd = (): Term => {
    const items = [parseUnary()]
    while (peek()?.t === 'and') {
      pos++
      items.push(parseUnary())
    }
    return items.length === 1 ? items[0] : { kind: 'and', items }
  }
  const parseUnary = (): Term => {
    if (peek()?.t === '(') {
      pos++
      const inner = parseOr()
      if (peek()?.t !== ')') fail()
      pos++
      return inner
    }
    return parseTerm()
  }
  const lit = (): Part[] | null => {
    const token = peek()
    if (token?.t !== 'lit') return null
    pos++
    return token.parts
  }
  const parseTerm = (): Term => {
    const token = peek()
    const op = token?.t === 'op' ? token.op : null
    if (op) pos++
    const from = lit()
    if (peek()?.t === '..') {
      pos++
      const to = lit()
      if (op || (!from && !to)) fail()
      return { kind: 'range', from, to }
    }
    if (!from) fail()
    return { kind: 'value', op: op ?? '=', value: from! }
  }

  const term = parseOr()
  if (pos < tokens.length) fail()
  return term
}

// ---------------------------------------------------------------------------
// Values

/** What the list is asked on: today's date on this computer. */
export interface FilterContext {
  /** YYYY-MM-DD, local. */
  today: string
  resources: MetaResource[]
}

/** The local date as YYYY-MM-DD (never through UTC: that would be tomorrow in the evening). */
export function localToday(now = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

/** Plain date arithmetic, in UTC so no time zone moves the day. */
function toUtc(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
function fromUtc(d: Date): string {
  return d.toISOString().slice(0, 10)
}
function addDays(date: string, days: number): string {
  const d = toUtc(date)
  d.setUTCDate(d.getUTCDate() + days)
  return fromUtc(d)
}
function addMonths(date: string, months: number): string {
  const d = toUtc(date)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return fromUtc(d)
}
function validDate(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null
  }
  return fromUtc(date)
}
function monthEnd(date: string): string {
  return addDays(addMonths(`${date.slice(0, 7)}-01`, 1), -1)
}

/** First and last day (inclusive) of what a date word or date means; null: not a date. */
export function dateBounds(text: string, today: string): [string, string] | null {
  const s = text.trim().toLowerCase()
  const relative = /^(t|today|auj)(?:\s*([+-])\s*(\d{1,4})\s*([djwsmya])?)?$/.exec(s)
  if (relative) {
    if (!relative[2]) return [today, today]
    const n = Number(relative[3]) * (relative[2] === '-' ? -1 : 1)
    const unit = relative[4] ?? 'd'
    const date =
      unit === 'w' || unit === 's'
        ? addDays(today, 7 * n)
        : unit === 'm'
          ? addMonths(today, n)
          : unit === 'y' || unit === 'a'
            ? addMonths(today, 12 * n)
            : addDays(today, n)
    return [date, date]
  }
  if (s === 'cw' || s === 'sc') {
    // Monday to Sunday.
    const monday = addDays(today, -((toUtc(today).getUTCDay() + 6) % 7))
    return [monday, addDays(monday, 6)]
  }
  if (s === 'cm' || s === 'mc') return [`${today.slice(0, 7)}-01`, monthEnd(today)]
  if (s === 'cy' || s === 'ac') return [`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`]
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  if (m) {
    const d = validDate(Number(m[1]), Number(m[2]), Number(m[3]))
    return d ? [d, d] : null
  }
  m = /^(\d{4})-(\d{1,2})$/.exec(s)
  if (m) {
    const first = validDate(Number(m[1]), Number(m[2]), 1)
    return first ? [first, monthEnd(first)] : null
  }
  m = /^(\d{4})$/.exec(s)
  if (m) return [`${m[1]}-01-01`, `${m[1]}-12-31`]
  m = /^(\d{1,2})-(\d{1,2})$/.exec(s)
  if (m) {
    const d = validDate(Number(today.slice(0, 4)), Number(m[1]), Number(m[2]))
    return d ? [d, d] : null
  }
  m = /^(\d{1,2})$/.exec(s)
  if (m) {
    const d = validDate(Number(today.slice(0, 4)), Number(today.slice(5, 7)), Number(m[1]))
    return d ? [d, d] : null
  }
  return null
}

/** Midnight at the start of a local day, as the server's UTC instant. */
function dayStart(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/**
 * What a value covers: one value (lo = hi), or a span. hiOpen: hi is the first
 * value after it (a day of a timestamp ends at the next midnight).
 */
interface Bounds {
  lo: unknown
  hi: unknown
  hiOpen: boolean
}

function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()
}

const TRUE_WORDS = ['true', 'yes', 'oui', 'vrai', '1']
const FALSE_WORDS = ['false', 'no', 'non', 'faux', '0']

function badValue(field: MetaField, text: string): never {
  throw new FilterError('filterBadValue', { text, field: field.label })
}

/** A typed value as the server reads it, or the span it covers. */
function bounds(field: MetaField, parts: Part[], ctx: FilterContext): Bounds {
  const text = partsText(parts)
  const point = (v: unknown): Bounds => ({ lo: v, hi: v, hiOpen: false })
  switch (field.type) {
    case 'integer': {
      const n = pastedNumber(text)
      if (n === null || !/^-?\d+$/.test(n) || !Number.isSafeInteger(Number(n))) {
        return badValue(field, text)
      }
      return point(Number(n))
    }
    case 'decimal': {
      const n = pastedNumber(text)
      return n === null ? badValue(field, text) : point(n)
    }
    case 'boolean': {
      const v = fold(text)
      if (TRUE_WORDS.includes(v)) return point(true)
      if (FALSE_WORDS.includes(v)) return point(false)
      return badValue(field, text)
    }
    case 'enum': {
      const v = fold(text)
      const found = field.values?.find((e) => fold(e.value) === v || fold(e.label) === v)
      return found ? point(found.value) : badValue(field, text)
    }
    case 'date': {
      const b = dateBounds(text, ctx.today)
      return b ? { lo: b[0], hi: b[1], hiOpen: false } : badValue(field, text)
    }
    case 'timestamp': {
      const time = /^(\d{4}-\d{1,2}-\d{1,2})[ T](\d{1,2}):(\d{2})$/.exec(text.trim())
      if (time) {
        const day = dateBounds(time[1], ctx.today)
        const [h, min] = [Number(time[2]), Number(time[3])]
        if (!day || h > 23 || min > 59) return badValue(field, text)
        const [y, m, d] = day[0].split('-').map(Number)
        const start = new Date(y, m - 1, d, h, min)
        const iso = (x: Date): string => x.toISOString().replace(/\.\d{3}Z$/, 'Z')
        return { lo: iso(start), hi: iso(new Date(start.getTime() + 60_000)), hiOpen: true }
      }
      const b = dateBounds(text, ctx.today)
      return b
        ? { lo: dayStart(b[0]), hi: dayStart(addDays(b[1], 1)), hiOpen: true }
        : badValue(field, text)
    }
    default:
      return point(text)
  }
}

/** Unquoted * and ? in a value: where they are decides contains / starts with. */
function wildcards(parts: Part[]): { text: string; positions: number[] } {
  let text = ''
  const positions: number[] = []
  for (const p of parts) {
    for (const ch of p.text) {
      if (!p.quoted && (ch === '*' || ch === '?')) positions.push(text.length)
      text += ch
    }
  }
  return { text, positions }
}

// ---------------------------------------------------------------------------
// Turning a tree into the server's conditions

/** A reference filtered by its target's title: its ids are looked up when the list is asked for. */
export interface Lookup {
  /** The list's field holding the reference. */
  field: string
  targetKey: string
  /** On the target: which rows the text names. */
  where: FilterNode
  /** "<>C001": every row but those. */
  negate: boolean
  /** What was typed, for a message. */
  text: string
}

/** Conditions, some of which wait for a lookup. Plain JSON (a query key). */
export type Plan =
  FilterNode | { and: Plan[] } | { or: Plan[] } | { not: Plan } | { lookup: Lookup }

function need(field: MetaField, op: OperatorName, text: string): void {
  if (!(field.operators ?? []).includes(op)) {
    throw new FilterError('filterNotOffered', { text, field: field.label })
  }
}

function cond(field: MetaField, op: OperatorName, value: unknown, text: string): FilterNode {
  need(field, op, text)
  return { field: field.name, op, value }
}

function and(items: Plan[]): Plan {
  const flat = items.flatMap((p) => ('and' in p ? p.and : [p]))
  return flat.length === 1 ? flat[0] : { and: flat }
}

/** Several "equals" on the field become one "in" (fewer conditions for the server's limit of 20). */
function or(field: MetaField, items: Plan[]): Plan {
  const flat = items.flatMap((p) => ('or' in p ? p.or : [p]))
  if (flat.length === 1) return flat[0]
  const equals = flat.every((p) => 'op' in p && p.op === 'equals' && p.field === field.name)
  if (equals && flat.length <= 100 && (field.operators ?? []).includes('in')) {
    return { field: field.name, op: 'in', value: flat.map((p) => (p as { value: unknown }).value) }
  }
  return { or: flat }
}

/** The lowest value of a span, as "from" (>=). */
function atLeast(field: MetaField, b: Bounds, text: string): FilterNode {
  return cond(field, 'greaterThanOrEquals', b.lo, text)
}
/** Its highest, as "to": up to and with hi, or before the first value after it. */
function atMost(field: MetaField, b: Bounds, text: string): FilterNode {
  return b.hiOpen
    ? cond(field, 'lessThan', b.hi, text)
    : cond(field, 'lessThanOrEquals', b.hi, text)
}

/** NAV's "@" (ignore case): the server's comparisons already ignore it. */
function withoutAt(parts: Part[]): Part[] {
  const [first, ...rest] = parts
  if (!first || first.quoted || !first.text.startsWith('@')) return parts
  const text = first.text.slice(1)
  return text === '' ? rest : [{ text, quoted: false }, ...rest]
}

function compileValue(field: MetaField, op: Comparison, typed: Part[], ctx: FilterContext): Plan {
  const parts = withoutAt(typed)
  const text = partsText(parts)
  // '' : empty.
  if (text === '' && parts.every((p) => p.quoted)) {
    if (op !== '=' && op !== '<>') throw new FilterError('filterSyntax', { text: `${op}''` })
    return cond(field, 'isNull', op === '=', `${op}''`)
  }
  const wild = wildcards(parts)
  if (wild.positions.length > 0) return compilePattern(field, op, wild)

  const b = bounds(field, parts, ctx)
  const span = b.lo !== b.hi || b.hiOpen
  switch (op) {
    case '=':
      return span
        ? and([atLeast(field, b, text), atMost(field, b, text)])
        : cond(field, 'equals', b.lo, text)
    case '<>':
      if (!span) return cond(field, 'notEquals', b.lo, text)
      return {
        or: [
          cond(field, 'lessThan', b.lo, text),
          b.hiOpen
            ? cond(field, 'greaterThanOrEquals', b.hi, text)
            : cond(field, 'greaterThan', b.hi, text)
        ]
      }
    case '<':
      return cond(field, 'lessThan', b.lo, text)
    case '<=':
      return atMost(field, b, text)
    case '>':
      return b.hiOpen
        ? cond(field, 'greaterThanOrEquals', b.hi, text)
        : cond(field, 'greaterThan', b.hi, text)
    case '>=':
      return atLeast(field, b, text)
  }
}

function compilePattern(
  field: MetaField,
  op: Comparison,
  wild: { text: string; positions: number[] }
): Plan {
  const { text, positions } = wild
  if (op !== '=' && op !== '<>') throw new FilterError('filterWildcard', { text })
  // An enum: the pattern is matched here, on its values' labels.
  if (field.type === 'enum') {
    const re = new RegExp(
      `^${[...text]
        .map((ch, i) =>
          positions.includes(i)
            ? ch === '*'
              ? '.*'
              : '.'
            : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        )
        .join('')}$`
    )
    const values = (field.values ?? [])
      .filter((e) => re.test(fold(e.label)) || re.test(fold(e.value)))
      .map((e) => e.value)
    if (values.length === 0) throw new FilterError('filterBadValue', { text, field: field.label })
    const node =
      values.length === 1 ? cond(field, 'equals', values[0], text) : cond(field, 'in', values, text)
    return op === '<>' ? { not: node } : node
  }
  if (field.type !== 'string') throw new FilterError('filterWildcard', { text })
  const last = text.length - 1
  const inner = text.slice(1, -1)
  let node: FilterNode
  if (
    positions.length === 2 &&
    positions[0] === 0 &&
    positions[1] === last &&
    text[0] === '*' &&
    text[last] === '*' &&
    inner !== ''
  ) {
    node = cond(field, 'contains', inner, text)
  } else if (positions.length === 1 && positions[0] === last && text[last] === '*' && last > 0) {
    node = cond(field, 'startsWith', text.slice(0, -1), text)
  } else if ((field.operators ?? []).includes('like')) {
    node = { field: field.name, op: 'like', value: likePattern(text, positions) }
  } else {
    // w*od, *ood, wo?d: the server has no operator for these yet (docs/ROADMAP.md).
    throw new FilterError('filterNeedsServer', { text })
  }
  return op === '<>' ? { not: node } : node
}

/**
 * The value of "like": * any run, ? one character, a backslash before a literal
 * *, ? or backslash (quoted text keeps its wildcards as plain characters).
 */
export function likePattern(text: string, positions: number[]): string {
  return [...text]
    .map((ch, i) => (positions.includes(i) || !'*?\\'.includes(ch) ? ch : `\\${ch}`))
    .join('')
}

function compileTerm(field: MetaField, term: Term, ctx: FilterContext): Plan {
  switch (term.kind) {
    case 'and':
      return and(term.items.map((t) => compileTerm(field, t, ctx)))
    case 'or':
      return or(
        field,
        term.items.map((t) => compileTerm(field, t, ctx))
      )
    case 'value':
      return compileValue(field, term.op, term.value, ctx)
    case 'range': {
      const text = `${term.from ? partsText(term.from) : ''}..${term.to ? partsText(term.to) : ''}`
      const parts: Plan[] = []
      if (term.from) parts.push(atLeast(field, bounds(field, term.from, ctx), text))
      if (term.to) parts.push(atMost(field, bounds(field, term.to, ctx), text))
      return and(parts)
    }
  }
}

/** Whether a tree is only '' or <>'' (said of the reference itself, not of its target). */
function emptyTest(term: Term): Comparison | null {
  if (term.kind !== 'value' || (term.op !== '=' && term.op !== '<>')) return null
  return partsText(term.value) === '' && term.value.every((p) => p.quoted) ? term.op : null
}

/**
 * One field's expression as conditions; null when the text is blank. Throws a
 * FilterError for what cannot be read or asked for.
 */
export function compileExpression(
  field: MetaField,
  source: string,
  ctx: FilterContext
): Plan | null {
  const term = parseExpression(source)
  if (!term) return null
  if (field.type !== 'reference') return compileTerm(field, term, ctx)

  const empty = emptyTest(term)
  if (empty) return cond(field, 'isNull', empty === '=', source.trim())
  const target = ctx.resources.find((r) => r.key === field.ref)
  const titleField = target?.fields.find((f) => f.name === target.title)
  if (!target || !titleField || !titleField.filterable || titleField.type === 'reference') {
    throw new FilterError('filterNotOffered', { text: source.trim(), field: field.label })
  }
  need(field, 'in', source.trim())
  // "<>C001": the rows naming C001 are looked up, then left out.
  const negate = term.kind === 'value' && term.op === '<>'
  const positive: Term = negate ? { ...term, op: '=' } : term
  const where = compileTerm(titleField, positive, ctx) as FilterNode
  return {
    lookup: { field: field.name, targetKey: target.key, where, negate, text: source.trim() }
  }
}

// ---------------------------------------------------------------------------
// Asking for the lookups

/** At most this many target rows per reference expression. */
export const MAX_LOOKUP = 100

/** A plan with its lookups done: conditions, or a list that is all rows / no row. */
export type Resolved = FilterNode | 'all' | 'none'

/** The ids of a target's rows matching `where`, and whether more match. */
export type FindIds = (
  targetKey: string,
  where: FilterNode,
  limit: number
) => Promise<{ ids: number[]; more: boolean }>

export async function resolvePlan(plan: Plan, findIds: FindIds): Promise<Resolved> {
  if ('lookup' in plan) {
    const l = plan.lookup
    const { ids, more } = await findIds(l.targetKey, l.where, MAX_LOOKUP)
    if (more) throw new FilterError('filterTooManyMatches', { text: l.text, max: MAX_LOOKUP })
    if (ids.length === 0) return l.negate ? 'all' : 'none'
    const node: FilterNode = { field: l.field, op: 'in', value: ids }
    return l.negate ? { not: node } : node
  }
  if ('and' in plan) {
    const items = await Promise.all(plan.and.map((p) => resolvePlan(p, findIds)))
    if (items.includes('none')) return 'none'
    const kept = items.filter((i): i is FilterNode => i !== 'all')
    return kept.length === 0 ? 'all' : kept.length === 1 ? kept[0] : { and: kept }
  }
  if ('or' in plan) {
    const items = await Promise.all(plan.or.map((p) => resolvePlan(p, findIds)))
    if (items.includes('all')) return 'all'
    const kept = items.filter((i): i is FilterNode => i !== 'none')
    return kept.length === 0 ? 'none' : kept.length === 1 ? kept[0] : { or: kept }
  }
  if ('not' in plan) {
    const inner = await resolvePlan(plan.not, findIds)
    return inner === 'all' ? 'none' : inner === 'none' ? 'all' : { not: inner }
  }
  return plan
}
