import { Modal } from '@mantine/core'
import { useLocation } from '@tanstack/react-router'
import { useMemo, useState, type ReactNode } from 'react'
import type { Id } from '../api/types'
import { useMeta } from '../platform/meta'
import { useText } from '../platform/useText'
import { CrashPanel, ErrorBoundary } from '../shell/ErrorBoundary'
import { recordModalSize } from './modalSize'
import { RecordModal } from './RecordModal'
import { RecordStackContext, type RecordStackApi } from './recordStackContext'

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
  // Another page: the records opened over the last one close (each saved as it was left).
  const { pathname } = useLocation()
  const [shownOn, setShownOn] = useState(pathname)
  if (shownOn !== pathname) {
    setShownOn(pathname)
    if (entries.length > 0) setEntries([])
  }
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
      remove: (key) => setEntries((e) => e.filter((x) => x.key !== key))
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
        const close = (): void => {
          api.remove(entry.key)
          entry.onClose?.()
        }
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
                setEntries((e) => e.map((x) => (x.key === entry.key ? { ...x, id } : x)))
              }}
              onClose={close}
              opener={entry.opener}
              inset={large ? largeUnder : 0}
              // A large record shown over it: only this one's frame shows, around that one.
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
