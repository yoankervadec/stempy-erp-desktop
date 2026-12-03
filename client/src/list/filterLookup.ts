import { queryList } from '../api/query'
import type { MetaResource, QuerySpec } from '../api/types'
import { FilterError, resolvePlan, type FindIds, type Plan } from './filterExpression'

/** Finds a target's ids for a reference typed by its title (one QUERY per expression). */
export function findIdsIn(resources: MetaResource[]): FindIds {
  return async (targetKey, where, limit) => {
    const target = resources.find((r) => r.key === targetKey)
    if (!target) return { ids: [], more: false }
    const answer = await queryList(target, { where, page: { limit } })
    const ids = answer.data
      .map((row) => row[target.idField])
      .filter((id): id is number => typeof id === 'number')
    return { ids, more: answer.page.hasMore }
  }
}

/**
 * Asks for a page of the list with its filters: their lookups first, then the
 * list, or no request at all when a filter matches nothing. A FilterError (more
 * than 100 matches) comes back with the client's text for it.
 */
export async function queryFiltered(
  resource: MetaResource,
  resources: MetaResource[],
  spec: Omit<QuerySpec, 'where'>,
  plan: Plan | undefined,
  message: (e: FilterError) => string
): ReturnType<typeof queryList> {
  let where
  try {
    where = plan ? await resolvePlan(plan, findIdsIn(resources)) : 'all'
  } catch (e) {
    throw e instanceof FilterError ? new Error(message(e)) : e
  }
  if (where === 'none') {
    return {
      data: [],
      page: { limit: spec.page?.limit ?? 50, offset: spec.page?.offset ?? 0, hasMore: false }
    }
  }
  return queryList(resource, where === 'all' ? spec : { ...spec, where })
}
