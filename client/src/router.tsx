import {
  createHashHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter
} from '@tanstack/react-router'
import { fetchHome } from './api/home'
import type { Language, Meta } from './api/types'
import { prefetchList } from './list/listQuery'
import { overrides } from './overrides/registry'
import { decodeListFilter, LIST_FILTER_PARAM } from './platform/drillDown'
import type { PreferenceStore } from './platform/preferences'
import { queryClient } from './platform/queryClient'
import { reportAsked, reportQueryOptions, reportRunsFromUrl } from './report/reportQuery'
import { PosDraft } from './pos/draft/PosDraft'
import { POS_DRAFT_PATH } from './pos/draft/path'
import { PosPage } from './pos/PosPage'
import { HOME_KEY, HomePage } from './screens/HomePage'
import { RecordPage } from './screens/RecordPage'
import { ReportPage } from './screens/ReportPage'
import { ResourcePage } from './screens/ResourcePage'
import { ScreenPage } from './screens/ScreenPage'
import { AppLayout } from './shell/AppLayout'
import { PageCrash, PageNotFound, WindowCrash } from './shell/RouteCrash'

/** What the loaders read: given by App.tsx, once /meta and the preferences are in. */
export interface RouterContext {
  meta: Meta
  preferences: PreferenceStore
  companyId: number
  language: Language
}

/**
 * A page shows once its data is in: its loader asks for it while the page before
 * stays on screen, with the busy cursor (AppLayout). No pending component, so the
 * router never shows a blank page in between. A loader that fails leaves the error to
 * the screen, which asks again and shows it in place.
 */
async function quietly(load: () => Promise<unknown>): Promise<void> {
  try {
    await load()
  } catch {
    // The screen shows the error.
  }
}

/** A list's first rows (not a list drawn by an override, which asks on its own). */
function loadList(context: RouterContext, resourceKey: string, filter?: string): Promise<void> {
  const resource = context.meta.resources.find((r) => r.key === resourceKey)
  if (!resource || overrides[resource.key]?.list) return Promise.resolve()
  const linkFilter = decodeListFilter(filter) ?? undefined
  return quietly(() =>
    prefetchList(
      queryClient,
      resource,
      { ...context, resources: context.meta.resources },
      linkFilter
    )
  )
}

/**
 * The signed-in screens. Sign-in, the company choice and loading /meta happen
 * before the router is mounted (App.tsx), so every route can rely on /meta.
 */
const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: AppLayout,
  // The header itself failed: nothing of the app is left around the error.
  errorComponent: WindowCrash,
  notFoundComponent: PageNotFound
})

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: HomePage,
  // Counts of now: asked on each visit.
  loader: () =>
    quietly(() =>
      queryClient.fetchQuery({ queryKey: [HOME_KEY], queryFn: fetchHome, staleTime: 0 })
    )
})

/** Text values only, as the server reads them (see stringifySearch). */
function textSearch(search: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(search)
      .filter(([, v]) => typeof v === 'string')
      .map(([k, v]) => [k, v as string])
  )
}

/** A list; "?filter=[...]": the conditions a link opened it with (platform/drillDown.ts). */
const resourceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/r/$resourceKey',
  component: ResourcePage,
  validateSearch: textSearch,
  loaderDeps: ({ search }) => ({ filter: search[LIST_FILTER_PARAM] }),
  loader: ({ context, params, deps }) => loadList(context, params.resourceKey, deps.filter)
})

/** "new", or a stored record's id. */
const recordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/r/$resourceKey/$recordId',
  component: RecordPage,
  // The list under it; the record's modal waits for the record itself (RecordStack).
  loader: ({ context, params }) => loadList(context, params.resourceKey)
})

/** A report; its parameters, once run, in the query string (links and back / forward carry them). */
const reportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reports/$reportKey',
  component: ReportPage,
  validateSearch: textSearch,
  loaderDeps: ({ search }) => ({ search }),
  // A run the URL names: its answer. A report opened on its form asks for nothing.
  loader: ({ context, params, deps }) => {
    const report = context.meta.reports.find((r) => r.key === params.reportKey)
    if (!report) return
    const asked = reportAsked(report, deps.search)
    if (!reportRunsFromUrl(report, asked, deps.search)) return
    return quietly(() => queryClient.prefetchQuery(reportQueryOptions(report, asked)))
  }
})

/** A screen of /meta.screens, built by the client (overrides/registry.ts). */
const screenRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/s/$screenKey',
  component: ScreenPage
})

/** The POS (API_GUIDE 13i), in the main window for now: a kiosk window comes with the sale screens. */
const posRoute = createRoute({ getParentRoute: () => rootRoute, path: '/pos', component: PosPage })

/** DRAFT: the sale screen's layout on sample data, over the whole window (AppLayout). */
const posDraftRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: POS_DRAFT_PATH,
  component: PosDraft
})

const routeTree = rootRoute.addChildren([
  homeRoute,
  posRoute,
  posDraftRoute,
  resourceRoute,
  recordRoute,
  reportRoute,
  screenRoute
])

// Hash history: the renderer is one file (app://stempy/index.html), with no server-side routing.
// Plain query strings ("?accountNo=1100&from=2026-01-01"), not TanStack's JSON values:
// every value stays text, as the server reads it, and links stay readable.
export const router = createRouter({
  routeTree,
  // Given by App.tsx (RouterProvider's context).
  context: undefined as unknown as RouterContext,
  // A page that fails to draw shows the error in its place; the header, the menu and
  // the other pages still work. Another page (or Try again) clears it.
  defaultErrorComponent: PageCrash,
  history: createHashHistory(),
  parseSearch: (query) => Object.fromEntries(new URLSearchParams(query)),
  stringifySearch: (search) => {
    const entries = Object.entries(search)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => [k, String(v)])
    const query = new URLSearchParams(entries).toString()
    return query ? `?${query}` : ''
  }
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
