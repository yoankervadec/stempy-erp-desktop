import { useQuery } from '@tanstack/react-query'
import { queryList } from '../../api/query'
import type { Id } from '../../api/types'
import { useResource } from '../../platform/meta'

/**
 * User numbers for the user ids the scheduler answers with (createdBy,
 * requestedBy): it sends no `_refs`. Read from the user list when the caller
 * may read it; otherwise the id is all there is.
 */
export function useUserNames(ids: (Id | null | undefined)[]): (id: Id | null) => string {
  const users = useResource('user')
  const wanted = [...new Set(ids.filter((id): id is Id => typeof id === 'number'))].sort(
    (a, b) => a - b
  )
  const rows = useQuery({
    queryKey: ['scheduler-users', wanted],
    queryFn: () =>
      queryList(users!, {
        where: { field: 'id', op: 'in', value: wanted.slice(0, 100) },
        page: { limit: 100 }
      }),
    enabled: !!users?.can.read && wanted.length > 0,
    staleTime: 5 * 60_000
  })
  const byId = new Map((rows.data?.data ?? []).map((r) => [r.id as Id, String(r.userNo ?? '')]))
  return (id) => (id === null ? '' : (byId.get(id) ?? `#${id}`))
}
