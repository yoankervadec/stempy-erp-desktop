import { notifications } from '@mantine/notifications'
import { useRouter, type AnyRouter } from '@tanstack/react-router'
import type { Meta } from '../api/types'
import { useSession, useSessionInfo } from './session'
import { useText } from './useText'

/**
 * Deep links: `stempy://<company code><route>`, e.g. `stempy://LCS/r/salesInvoice/3`.
 * The route is the app's own path (router.tsx); the company says where it is, so a
 * link pasted by someone working in another company opens the right records.
 * Access is the server's: a link to something the user cannot read opens a page
 * that shows the server's refusal, as any other way of getting there would.
 */
export interface DeepLink {
  company: string
  path: string
  /** "?from=2026-01-01&to=2026-12-31": a report's parameters. */
  search?: string
}

const LINK = /^stempy:\/\/([^/?#\s]+)(\/[^?#\s]*)?(\?[^#\s]*)?$/i
const KEY = '[A-Za-z0-9_.-]+'
/** The routes a link may name: home, a list, a record (or a new one), a report, a screen. */
const ROUTE = new RegExp(`^/(?:r/${KEY}(?:/(?:\\d+|new))?|reports/${KEY}|s/${KEY})?$`)

/** A link from pasted text, or null when the text is not one. */
export function parseLink(text: string): DeepLink | null {
  const m = LINK.exec(text.trim())
  if (!m) return null
  let company: string
  try {
    company = decodeURIComponent(m[1])
  } catch {
    return null
  }
  const path = (m[2] ?? '/').replace(/\/+$/, '') || '/'
  if (!ROUTE.test(path)) return null
  return m[3] && m[3] !== '?' ? { company, path, search: m[3] } : { company, path }
}

/** Whether a route can be linked to. */
export function isLinkable(path: string): boolean {
  return ROUTE.test(path)
}

export function formatLink(link: DeepLink): string {
  return `stempy://${encodeURIComponent(link.company)}${link.path}${link.search ?? ''}`
}

/** The link as text, and as an HTML link named after the page for documents and mail. */
export function copyLink(link: DeepLink, title?: string): Promise<void> {
  const url = formatLink(link)
  const escape = (s: string): string =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  return window.stempy.clipboard.write({
    text: url,
    html: `<a href="${escape(url)}">${escape(title || url)}</a>`
  })
}

/** What a link opens, in words: the page's label from /meta, else its path. */
export function describeLink(link: DeepLink, meta: Meta): string {
  const [, kind, key, id] = link.path.split('/')
  const label =
    kind === 'r'
      ? meta.resources.find((r) => r.key === key)?.[id ? 'labelOne' : 'label']
      : kind === 'reports'
        ? meta.reports.find((r) => r.key === key)?.label
        : kind === 's'
          ? (meta.screens ?? []).find((s) => s.key === key)?.label
          : undefined
  const page = label ? [label, id].filter(Boolean).join(' ') : link.path
  return `${link.company} - ${page}`
}

/**
 * Goes to a path and answers whether it got there. A page with unsaved changes
 * may ask first: on "keep editing" nothing moves and this answers false at the
 * next navigation, never true. (Awaiting router.navigate instead hangs on a
 * blocked move and resolves at the next unrelated one.)
 */
export function leaveTo(router: AnyRouter, path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const unsubscribe = router.history.subscribe(() => {
      unsubscribe()
      resolve(router.history.location.pathname === path)
    })
    router.history.push(path)
  })
}

/** Opens a link: in this company, or after switching to the link's. */
export function useOpenLink(): (link: DeepLink) => Promise<void> {
  const t = useText()
  const router = useRouter()
  const info = useSessionInfo()
  const { setCompany } = useSession()
  return async (link) => {
    const company = info.companies.find((c) => c.code.toLowerCase() === link.company.toLowerCase())
    if (!company) {
      notifications.show({ color: 'red', message: t('linkNoCompany', { code: link.company }) })
      return
    }
    const href = `${link.path}${link.search ?? ''}`
    if (company.id === info.companyId) {
      router.history.push(href)
      return
    }
    // The open screen shows this company's records: leave it (and its unsaved
    // changes, if the user agrees) before switching.
    if (!(await leaveTo(router, '/'))) return
    await setCompany(company.id)
    // The screens mount again once the other company's /meta is in, on this path.
    router.history.push(href)
  }
}

/** The current company's code, for links to what is on screen. */
export function useCompanyCode(): string | undefined {
  const info = useSessionInfo()
  return info.companies.find((c) => c.id === info.companyId)?.code
}

/** A "Copy link" command's run, for a path (and query string) in the current company. */
export function useCopyLink(): (path: string, title?: string, search?: string) => void {
  const code = useCompanyCode()
  return (path, title, search) => {
    if (!code || !isLinkable(path)) return
    void copyLink({ company: code, path, ...(search ? { search } : {}) }, title)
  }
}
