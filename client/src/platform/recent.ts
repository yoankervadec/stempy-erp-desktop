import { useCallback, useMemo } from 'react'
import { usePreference } from './preferences'
import { useSessionInfo } from './session'

/** A page or record the user opened: its route and what it was called then. */
export interface RecentPage {
  path: string
  label: string
}

const MAX_RECENT = 20
const NONE: RecentPage[] = []

function isRecentList(value: unknown): value is RecentPage[] {
  return (
    Array.isArray(value) &&
    value.every(
      (x) =>
        typeof x === 'object' &&
        x !== null &&
        typeof (x as RecentPage).path === 'string' &&
        typeof (x as RecentPage).label === 'string'
    )
  )
}

/**
 * The pages and records the user opened last, newest first, per company (a
 * record's route names one of this company's rows). Kept with the user's
 * preferences, so they follow the user to another machine once the server keeps them.
 */
export function useRecentPages(): {
  recent: RecentPage[]
  remember: (path: string, label: string) => void
} {
  const { companyId } = useSessionInfo()
  const [stored, setRecent] = usePreference(`shell.recent.${companyId ?? 0}`, NONE, isRecentList)
  // A blank new record is never worth going back to (an older client may have kept one),
  // nor a list with a link's filter (an older build kept those).
  const recent = useMemo(
    () => stored.filter((r) => !r.path.endsWith('/new') && !/^\/r\/[^/?]+\?/.test(r.path)),
    [stored]
  )
  const remember = useCallback(
    (path: string, label: string) =>
      setRecent((list) => {
        if (path.endsWith('/new')) return list
        if (list[0]?.path === path && list[0].label === label) return list
        return [{ path, label }, ...list.filter((x) => x.path !== path)].slice(0, MAX_RECENT)
      }),
    [setRecent]
  )
  return { recent, remember }
}
