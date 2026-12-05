import { countList, queryList } from '../api/query'
import type { CountResponse, FilterNode, MetaResource, QuerySpec } from '../api/types'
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
 * The list's QUERY "where" from its filters, their lookups done: "all" without
 * a filter, "none" when a filter matches nothing. A FilterError (more than 100
 * matches) comes back with the client's text for it.
 */
export async function resolveWhere(
  resources: MetaResource[],
  plan: Plan | undefined,
  message: (e: FilterError) => string
): Promise<FilterNode | 'all' | 'none'> {
  try {
    return plan ? await resolvePlan(plan, findIdsIn(resources)) : 'all'
  } catch (e) {
    throw e instanceof FilterError ? new Error(message(e)) : e
  }
}

/**
 * Asks for a page of the list with its filters: their lookups first, then the
 * list, or no request at all when a filter matches nothing.
 */
export async function queryFiltered(
  resource: MetaResource,
  resources: MetaResource[],
  spec: Omit<QuerySpec, 'where'>,
  plan: Plan | undefined,
  message: (e: FilterError) => string
): ReturnType<typeof queryList> {
  const where = await resolveWhere(resources, plan, message)
  if (where === 'none') {
    return {
      data: [],
      page: { limit: spec.page?.limit ?? 50, offset: spec.page?.offset ?? 0, hasMore: false }
    }
  }
  return queryList(resource, where === 'all' ? spec : { ...spec, where })
}

/**
 * How many rows the list holds with its filters and search (QUERY {path}/count,
 * at most 10,000, then `more`): none at all when a filter matches nothing.
 */
export async function countFiltered(
  resource: MetaResource,
  resources: MetaResource[],
  search: string | undefined,
  plan: Plan | undefined,
  message: (e: FilterError) => string
): Promise<CountResponse> {
  const where = await resolveWhere(resources, plan, message)
  if (where === 'none') return { count: 0, more: false }
  return countList(resource, {
    ...(where === 'all' ? {} : { where }),
    ...(search ? { search } : {})
  })
}
