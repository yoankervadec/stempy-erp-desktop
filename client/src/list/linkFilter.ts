import type { Condition, Language, MetaResource } from '../api/types'
import { formatValue } from '../platform/format'
import type { AppliedFilter } from './filters'

let nextId = 0

/**
 * A list link's conditions (a drill-down, a Navigate line, a cue) as the list's
 * filters, so the filter pane shows them and the user can change or remove them.
 * A field /meta does not describe keeps its name and its raw value.
 */
export function fromLinkFilter(
  resource: MetaResource,
  where: Condition[],
  language: Language
): AppliedFilter[] {
  return where.map((c) => {
    const id = `link${++nextId}`
    if (c.op === 'isNull') {
      return {
        id,
        field: c.field,
        choice: c.value === false ? 'isNotEmpty' : 'isEmpty',
        value: undefined,
        display: ''
      }
    }
    const field = resource.fields.find((f) => f.name === c.field)
    const one = (v: unknown): string =>
      // A reference has no title here (no _refs): its id.
      field && field.type !== 'reference' ? formatValue(field, v, undefined, language) : String(v)
    const display = Array.isArray(c.value) ? c.value.map(one).join(', ') : one(c.value)
    return { id, field: c.field, choice: c.op, value: c.value, display }
  })
}
