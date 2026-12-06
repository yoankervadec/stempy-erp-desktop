import type { MetaResource } from '../api/types'

/**
 * A record modal is small or large. Small: a plain lookup table (currency, unit of
 * measure), one section and nothing beside or under it but the History tab. Large,
 * nearly the whole window: everything else (products, customers, documents). Read
 * from the layout /meta sends, so the server adds no size hint of its own.
 */
export type RecordModalSize = 'small' | 'large'

export function recordModalSize(resource: MetaResource): RecordModalSize {
  const { sections, collections, summary, tabs, factboxes } = resource.layout
  const plain =
    sections.length <= 1 &&
    collections.length === 0 &&
    summary.length === 0 &&
    (factboxes ?? []).length === 0 &&
    tabs.every((tab) => tab.name === 'history')
  return plain ? 'small' : 'large'
}
