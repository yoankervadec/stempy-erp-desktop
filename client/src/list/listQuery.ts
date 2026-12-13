import { infiniteQueryOptions, type QueryClient } from '@tanstack/react-query'
import type { SortingState } from '@tanstack/react-table'
import { sortOrDefault } from '../api/query'
import type { Condition, Language, MetaResource, QuerySpec } from '../api/types'
import { text } from '../platform/i18n'
import type { PreferenceStore } from '../platform/preferences'
import { FilterError, localToday, type Plan } from './filterExpression'
import { queryFiltered } from './filterLookup'
import { toPlan, type AppliedFilter } from './filters'
import { EMPTY_LAYOUT, isListLayout, resolveSorting } from './layout'
import { fromLinkFilter } from './linkFilter'
import { EMPTY_VIEWS, isListViews, readViews, toApplied, viewsKey, type ListViews } from './views'

/** Rows asked at a time: the next chunk comes as the list is scrolled to its end. */
export const LIST_CHUNK = 100

/** What a list asks besides its filters and paging: its sort and search. */
export type ListSpec = Pick<QuerySpec, 'sort' | 'search'>

/** The sort (the user's, else the resource's default) and search a list asks with. */
export function listSpec(resource: MetaResource, sorting: SortingState, search: string): ListSpec {
  return {
    sort: sortOrDefault(
      resource,
      sorting.map((s) => ({ field: s.id, dir: s.desc ? 'desc' : 'asc' }))
    ),
    ...(resource.searchable && search ? { search: search.slice(0, 100) } : {})
  }
}

/**
 * A list's rows, chunk by chunk (QUERY with page.offset, until page.hasMore is
 * false). Under the list's key, so what refreshes the list (a record saved) asks
 * again for every chunk shown.
 */
// The options' type is infiniteQueryOptions' own (it carries the key's data type).
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function listQueryOptions(
  resource: MetaResource,
  resources: MetaResource[],
  spec: ListSpec,
  plan: Plan | undefined,
  message: (e: FilterError) => string
) {
  return infiniteQueryOptions({
    queryKey: ['list', resource.key, spec, plan ?? null],
    queryFn: ({ pageParam }) =>
      queryFiltered(
        resource,
        resources,
        { ...spec, page: { limit: LIST_CHUNK, offset: pageParam } },
        plan,
        message
      ),
    initialPageParam: 0,
    getNextPageParam: (last, _all, offset) => (last.page.hasMore ? offset + LIST_CHUNK : undefined),
    // Read just before the page showed (its route's loader): not asked again on mount.
    staleTime: 5_000
  })
}

/** What a list opens on: a link's conditions, else the last saved view used. */
export interface ListOpening {
  activeViewId: string | null
  filters: AppliedFilter[]
  search: string
}

export function listOpening(
  resource: MetaResource,
  views: ListViews,
  linkFilter: Condition[] | undefined,
  language: Language
): ListOpening {
  if (linkFilter) {
    return {
      activeViewId: null,
      filters: fromLinkFilter(resource, linkFilter, language),
      search: ''
    }
  }
  const view = views.views.find((v) => v.id === views.last)
  return { activeViewId: view?.id ?? null, filters: toApplied(view), search: view?.search ?? '' }
}

/**
 * The first chunk of a list as it will open (the user's sort, the last view or the
 * link's filters), asked before its page shows: the route's loader. A list that
 * cannot be asked (a filter that no longer reads) is left to the screen.
 */
export async function prefetchList(
  queryClient: QueryClient,
  resource: MetaResource,
  context: {
    resources: MetaResource[]
    preferences: PreferenceStore
    companyId: number
    language: Language
  },
  linkFilter?: Condition[]
): Promise<void> {
  const { preferences, language, resources } = context
  const rawLayout = preferences.get(`list.${resource.key}`)
  const layout = rawLayout !== undefined && isListLayout(rawLayout) ? rawLayout : EMPTY_LAYOUT
  const rawViews = preferences.get(viewsKey(resource.key, context.companyId))
  const views = readViews(
    resource,
    rawViews !== undefined && isListViews(rawViews) ? rawViews : EMPTY_VIEWS
  )
  const opening = listOpening(resource, views, linkFilter, language)
  let plan: Plan | undefined
  try {
    plan = toPlan(resource, opening.filters, { today: localToday(), resources })
  } catch {
    return
  }
  const spec = listSpec(resource, resolveSorting(resource, layout.sort), opening.search.trim())
  await queryClient.prefetchInfiniteQuery(
    listQueryOptions(resource, resources, spec, plan, (e) => text(language, e.key, e.params))
  )
}
