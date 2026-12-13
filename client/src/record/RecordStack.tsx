import { Modal } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation, useRouter } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getRecord, recordQueryKey } from '../api/records'
import type { Id } from '../api/types'
import { useMeta } from '../platform/meta'
import { useText } from '../platform/useText'
import { CrashPanel, ErrorBoundary } from '../shell/ErrorBoundary'
import { recordModalSize } from './modalSize'
import { RecordModal } from './RecordModal'
import { RecordStackContext, type ListNav, type RecordStackApi } from './recordStackContext'

interface Entry {
  key: number
  resourceKey: string
  id: Id | null
  onClose?: () => void
  onCreated?: (id: Id) => void
  /** What had the focus when it opened: it gets it back when the record closes. */
  opener: Element | null
  /** Read and showing (until then, its modal waits and the cursor is busy). */
  shown: boolean
}

let nextKey = 0

/** Holds the open records and draws their modals, over the page. */
export function RecordStackProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const meta = useMeta()
  const t = useText()
  const [entries, setEntries] = useState<Entry[]>([])
  const queryClient = useQueryClient()
  /** Where each entry's last step landed, before it shows: the next step starts there. */
  const stepped = useRef(new Map<number, Id>())
  // The page's list, when it offers its rows' order (ListScreen).
  const [listNav, setListNavState] = useState<{ resourceKey: string; nav: ListNav } | null>(null)
  // Another page: the records opened over the last one close (each saved as it was left).
  const { pathname } = useLocation()
  const [shownOn, setShownOn] = useState(pathname)
  if (shownOn !== pathname) {
    setShownOn(pathname)
    if (entries.length > 0) setEntries([])
  }
  // Any page opened, even the one under the records with another query string (a
  // FactBox's list filtered on the customer) or the very same: they close too. Not a
  // replace: that rewrites the address of the page as it is.
  const router = useRouter()
  useEffect(
    () =>
      router.history.subscribe(({ action }) => {
        if (action.type !== 'REPLACE') setEntries((e) => (e.length > 0 ? [] : e))
      }),
    [router]
  )
  const api = useMemo<RecordStackApi>(
    () => ({
      open: (resourceKey, id, options) => {
        const key = ++nextKey
        const opener = document.activeElement
        setEntries((e) =>
          // The same record asked again while it loads (a second click): once is enough.
          e.some((x) => !x.shown && x.resourceKey === resourceKey && x.id === id && id !== null)
            ? e
            : [
                ...e,
                {
                  key,
                  resourceKey,
                  id,
                  onClose: options?.onClose,
                  onCreated: options?.onCreated,
                  opener,
                  shown: false
                }
              ]
        )
        return key
      },
      remove: (key) => setEntries((e) => e.filter((x) => x.key !== key)),
      setListNav: (resourceKey, nav) =>
        setListNavState((current) =>
          nav ? { resourceKey, nav } : current?.resourceKey === resourceKey ? null : current
        )
    }),
    []
  )
  const isLarge = (key: string): boolean => {
    const r = meta.resources.find((x) => x.key === key)
    return !!r && recordModalSize(r) === 'large'
  }
  return (
    <RecordStackContext.Provider value={api}>
      {children}
      {entries.map((entry, index) => {
        const resource = meta.resources.find((r) => r.key === entry.resourceKey)
        if (!resource) return null
        // Large records stack as cascading frames; a small one opens over them as it is.
        const large = recordModalSize(resource) === 'large'
        const largeUnder = entries.slice(0, index).filter((x) => isLarge(x.resourceKey)).length
        const largeOver = entries
          .slice(index + 1)
          .filter((x) => x.shown && isLarge(x.resourceKey)).length
        const close = (): void => {
          api.remove(entry.key)
          entry.onClose?.()
        }
        // Opened over the page's list (not from another record): it steps through its rows.
        const lister = index === 0 && listNav?.resourceKey === resource.key ? listNav.nav : null
        const id = entry.id
        const nav =
          lister && id !== null
            ? {
                has: (dir: -1 | 1) => lister.has(id, dir),
                go: async (dir: -1 | 1): Promise<void> => {
                  const next = await lister.step(stepped.current.get(entry.key) ?? id, dir)
                  if (next === null) return
                  stepped.current.set(entry.key, next)
                  // Read before it shows: the modal changes record without a loader.
                  await queryClient.prefetchQuery({
                    queryKey: recordQueryKey(resource, next),
                    queryFn: () => getRecord(resource, next)
                  })
                  setEntries((e) => e.map((x) => (x.key === entry.key ? { ...x, id: next } : x)))
                  lister.show(next)
                }
              }
            : undefined
        return (
          // The modal's own frame failed (its body has a boundary of its own): an
          // error modal in its place, which closes as the record would.
          <ErrorBoundary
            key={entry.key}
            scope={`recordModal:${resource.key}`}
            fallback={(error, reset) => (
              <Modal opened onClose={close} title={resource.labelOne} size={640}>
                <CrashPanel
                  error={error}
                  kind="record"
                  onReset={reset}
                  extra={{ label: t('close'), onClick: close }}
                />
              </Modal>
            )}
          >
            <RecordModal
              resource={resource}
              id={entry.id}
              // A new record, once created, stays open as the stored one.
              onOpen={(id) => {
                // A new record's first save: whoever opened it may want it (a lookup).
                if (entry.id === null) entry.onCreated?.(id)
                stepped.current.delete(entry.key)
                setEntries((e) => e.map((x) => (x.key === entry.key ? { ...x, id } : x)))
              }}
              onClose={close}
              nav={nav}
              opener={entry.opener}
              inset={large ? largeUnder : 0}
              over={large ? largeOver : 0}
              // A large record shown over it: only this one's edge shows, above that one.
              covered={entries.slice(index + 1).some((x) => x.shown && isLarge(x.resourceKey))}
              // Over another large record, it stands on that one's frame: no second dimming.
              dimmed={!(large && largeUnder > 0)}
              onShown={() =>
                setEntries((e) => e.map((x) => (x.key === entry.key ? { ...x, shown: true } : x)))
              }
            />
          </ErrorBoundary>
        )
      })}
    </RecordStackContext.Provider>
  )
}
