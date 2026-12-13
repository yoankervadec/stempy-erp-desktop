import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter
} from '@tanstack/react-router'
import { PosPage } from './pos/PosPage'
import { HomePage } from './screens/HomePage'
import { RecordPage } from './screens/RecordPage'
import { ReportPage } from './screens/ReportPage'
import { ResourcePage } from './screens/ResourcePage'
import { ScreenPage } from './screens/ScreenPage'
import { AppLayout } from './shell/AppLayout'
import { PageCrash, PageNotFound, WindowCrash } from './shell/RouteCrash'

/**
 * The signed-in screens. Sign-in, the company choice and loading /meta happen
 * before the router is mounted (App.tsx), so every route can rely on /meta.
 */
const rootRoute = createRootRoute({
  component: AppLayout,
  // The header itself failed: nothing of the app is left around the error.
  errorComponent: WindowCrash,
  notFoundComponent: PageNotFound
})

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

/** The POS (API_GUIDE 13i), in the main window for now: a kiosk window comes with the sale screens. */
const posRoute = createRoute({ getParentRoute: () => rootRoute, path: '/pos', component: PosPage })

const routeTree = rootRoute.addChildren([
  homeRoute,
  posRoute,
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
