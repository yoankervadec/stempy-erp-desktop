import type { FilterNode, MetaParam, ParamLookup } from '../api/types'
import { toInput, toWire } from '../record/values'

/** A param's value as the server reads it, or undefined when it is empty. */
function filled(param: MetaParam | undefined, value: unknown): unknown {
  if (!param) return undefined
  const wire = toWire(param, value)
  return wire === null || wire === undefined || wire === '' ? undefined : wire
}

/**
 * The QUERY "where" narrowing a lookup's picker: each condition an equals, a
 * { field, param } one with the other param's current value, left out while that
 * param is empty. undefined: nothing narrows it.
 */
export function lookupWhere(
  lookup: ParamLookup,
  params: MetaParam[],
  values: Record<string, unknown>
): FilterNode | undefined {
  const conditions: FilterNode[] = []
  for (const c of lookup.where ?? []) {
    if ('param' in c) {
      const v = filled(
        params.find((p) => p.name === c.param),
        values[c.param]
      )
      if (v !== undefined) conditions.push({ field: c.field, op: 'equals', value: v })
    } else {
      conditions.push({ field: c.field, op: 'equals', value: c.value })
    }
  }
  if (conditions.length === 0) return undefined
  return conditions.length === 1 ? conditions[0] : { and: conditions }
}

/** The params whose lookup is narrowed by this one's value. */
function dependentsOf(params: MetaParam[], name: string): MetaParam[] {
  return params.filter((p) => (p.lookup?.where ?? []).some((c) => 'param' in c && c.param === name))
}

/**
 * The form's values with one param changed. A param whose picker this one
 * narrows is then probably stale (a dimension value of another dimension), so it
 * is emptied, and so on down the chain.
 */
export function withParam(
  params: MetaParam[],
  values: Record<string, unknown>,
  name: string,
  value: unknown
): Record<string, unknown> {
  const next = { ...values, [name]: value }
  if (value === values[name]) return next
  const seen = new Set([name])
  const queue = [name]
  while (queue.length > 0) {
    for (const dep of dependentsOf(params, queue.shift()!)) {
      if (seen.has(dep.name)) continue
      seen.add(dep.name)
      next[dep.name] = toInput(dep, null)
      queue.push(dep.name)
    }
  }
  return next
}
