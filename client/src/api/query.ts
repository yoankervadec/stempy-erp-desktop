import { callJson } from './client'
import type { CountResponse, ListResponse, MetaResource, QuerySpec, Row } from './types'

/** QUERY {path}: server-side filter, sort and paging. */
export function queryList(resource: MetaResource, spec: QuerySpec): Promise<ListResponse<Row>> {
  return callJson<ListResponse<Row>>({ method: 'QUERY', path: resource.path, body: spec })
}

/**
 * QUERY {path}/count with the list's where and search (sort and page are ignored):
 * how many rows it would show, at most 10,000 (then `more`).
 */
export function countList(
  resource: MetaResource,
  spec: Pick<QuerySpec, 'where' | 'search'>
): Promise<CountResponse> {
  return callJson<CountResponse>({ method: 'QUERY', path: `${resource.path}/count`, body: spec })
}

/** The QUERY sort: the user's, else the resource's own first order. */
export function sortOrDefault(resource: MetaResource, sort: QuerySpec['sort']): QuerySpec['sort'] {
  return sort && sort.length > 0 ? sort : resource.defaultSort
}
