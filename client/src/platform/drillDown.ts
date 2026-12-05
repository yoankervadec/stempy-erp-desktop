import type { Condition, Id, Link, LinkValue, Meta, OperatorName } from '../api/types'

/**
 * Links (API_GUIDE section 11, "Links"): where a report row or cell, a field,
 * a Navigate line, a FactBox or a cue leads. The server writes the link; this
 * fills in its values and says what to open. One resolver for all of them.
 */

/** A value at a dotted path: "amounts.closing". */
export function valueAt(value: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (o, key) =>
        o !== null && typeof o === 'object' ? (o as Record<string, unknown>)[key] : undefined,
      value
    )
}

/** What a link is filled from. */
export interface LinkContext {
  /** The clicked row, open record or report row. */
  row?: unknown
  /** The report's current parameters, as text (a run's URL). */
  params?: Record<string, string>
}

/** What a filled-in link opens. */
export type LinkTarget =
  | { kind: 'report'; report: string; params: Record<string, string> }
  | { kind: 'record'; resource: string; id: Id }
  | { kind: 'list'; resource: string; where: Condition[] }

function fill(v: LinkValue, ctx: LinkContext): unknown {
  if ('row' in v) return valueAt(ctx.row, v.row)
  if ('param' in v) return ctx.params?.[v.param]
  return v.value
}

function empty(v: unknown): boolean {
  return v === undefined || v === null || v === ''
}

/** An id from a filled value: a number, or a number written as text. */
function toId(v: unknown): Id | null {
  if (typeof v === 'number' && Number.isSafeInteger(v) && v > 0) return v
  if (typeof v === 'string' && /^\d+$/.test(v)) {
    const n = Number(v)
    return Number.isSafeInteger(n) && n > 0 ? n : null
  }
  return null
}

const OPERATORS: ReadonlySet<OperatorName> = new Set([
  'equals',
  'notEquals',
  'greaterThan',
  'greaterThanOrEquals',
  'lessThan',
  'lessThanOrEquals',
  'in',
  'contains',
  'startsWith',
  'like',
  'isNull'
])

/**
 * The link filled in from the row (or record) and the report's parameters, or
 * null when it leads nowhere: switched off by `unless`, a record type it does
 * not name (a manual entry), a value missing from the row, or a target this
 * user cannot see in /meta.
 */
export function resolveLink(
  link: Link | null | undefined,
  ctx: LinkContext,
  meta: Pick<Meta, 'resources' | 'reports'>
): LinkTarget | null {
  if (!link) return null
  if (link.unless && valueAt(ctx.row, link.unless) === true) return null

  if ('report' in link) {
    if (!meta.reports.some((r) => r.key === link.report)) return null
    const params: Record<string, string> = {}
    for (const [name, v] of Object.entries(link.params ?? {})) {
      const value = fill(v, ctx)
      // The others stay empty, as the report's form would leave them.
      if (!empty(value)) params[name] = String(value)
    }
    return { kind: 'report', report: link.report, params }
  }

  if ('record' in link) {
    let resource: string | undefined
    if (typeof link.record === 'string') resource = link.record
    else {
      const type = fill(link.record.by, ctx)
      resource = typeof type === 'string' ? link.record.resources[type] : undefined
    }
    if (!resource || !meta.resources.some((r) => r.key === resource)) return null
    const id = toId(fill(link.id, ctx))
    return id === null ? null : { kind: 'record', resource, id }
  }

  if ('list' in link) {
    if (!meta.resources.some((r) => r.key === link.list)) return null
    const where: Condition[] = []
    for (const c of link.where?.and ?? []) {
      if (!OPERATORS.has(c.op)) return null
      const value = fill(c.value, ctx)
      // A condition with nothing to compare would find everything, or fail: no link.
      if (empty(value)) return null
      where.push({ field: c.field, op: c.op, value })
    }
    return { kind: 'list', resource: link.list, where }
  }
  return null
}

/** The list route's query key for a link's filter. */
export const LIST_FILTER_PARAM = 'filter'

/** A list link's filter as the route's query string carries it. */
export function encodeListFilter(where: Condition[]): string {
  return JSON.stringify(where)
}

/** The conditions of a list route's filter; null when there is none or it is not one. */
export function decodeListFilter(text: string | undefined): Condition[] | null {
  if (!text) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 20) return null
  const out: Condition[] = []
  for (const c of parsed) {
    const x = c as Partial<Condition> | null
    if (!x || typeof x.field !== 'string' || !OPERATORS.has(x.op as OperatorName)) return null
    if (!('value' in x)) return null
    out.push({ field: x.field, op: x.op as OperatorName, value: x.value })
  }
  return out
}

/**
 * A report route's query key: its form is filled, not run (a link left a
 * required parameter empty). Not a parameter name the server uses.
 */
export const REPORT_FORM_ONLY = '_form'

/**
 * The route a target opens on: a report (run once its required parameters are
 * set, else only its form filled) or a filtered list. Records open in a modal.
 */
export function targetPath(target: LinkTarget, meta: Pick<Meta, 'reports'>): string {
  if (target.kind === 'report') {
    const report = meta.reports.find((r) => r.key === target.report)
    const missing = report?.params.some((p) => p.required && empty(target.params[p.name]))
    const query = new URLSearchParams({
      ...target.params,
      ...(missing ? { [REPORT_FORM_ONLY]: '1' } : {})
    }).toString()
    return `/reports/${target.report}${query ? `?${query}` : ''}`
  }
  if (target.kind === 'list') {
    const query = new URLSearchParams({
      [LIST_FILTER_PARAM]: encodeListFilter(target.where)
    }).toString()
    return `/r/${target.resource}?${query}`
  }
  return `/r/${target.resource}/${target.id}`
}
