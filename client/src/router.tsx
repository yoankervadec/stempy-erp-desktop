import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter
} from '@tanstack/react-router'
import { HomePage } from './screens/HomePage'
import { RecordPage } from './screens/RecordPage'
import { ReportPage } from './screens/ReportPage'
import { ResourcePage } from './screens/ResourcePage'
import { ScreenPage } from './screens/ScreenPage'
import { AppLayout } from './shell/AppLayout'

/**
 * The signed-in screens. Sign-in, the company choice and loading /meta happen
 * before the router is mounted (App.tsx), so every route can rely on /meta.
 */
const rootRoute = createRootRoute({ component: AppLayout })

const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: HomePage })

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
  validateSearch: textSearch
})

/** "new", or a stored record's id. */
const recordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/r/$resourceKey/$recordId',
  component: RecordPage
})

/** A report; its parameters, once run, in the query string (links and back / forward carry them). */
const reportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reports/$reportKey',
  component: ReportPage,
  validateSearch: textSearch
})

/** A screen of /meta.screens, built by the client (overrides/registry.ts). */
const screenRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/s/$screenKey',
  component: ScreenPage
})

const routeTree = rootRoute.addChildren([
  homeRoute,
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
