import { useLocation } from '@tanstack/react-router'
import { useMemo, useState, type ReactNode } from 'react'
import type { Id } from '../api/types'
import { useMeta } from '../platform/meta'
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
}

let nextKey = 0

/** Holds the open records and draws their modals, over the page. */
export function RecordStackProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const meta = useMeta()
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
        setEntries((e) => [
          ...e,
          {
            key,
            resourceKey,
            id,
            onClose: options?.onClose,
            onCreated: options?.onCreated,
            opener: document.activeElement
          }
        ])
        return key
      },
      remove: (key) => setEntries((e) => e.filter((x) => x.key !== key))
    }),
    []
  )
  return (
    <RecordStackContext.Provider value={api}>
      {children}
      {entries.map((entry) => {
        const resource = meta.resources.find((r) => r.key === entry.resourceKey)
        if (!resource) return null
        return (
          <RecordModal
            key={entry.key}
            resource={resource}
            id={entry.id}
            // A new record, once created, stays open as the stored one.
            onOpen={(id) => {
              // A new record's first save: whoever opened it may want it (a lookup).
              if (entry.id === null) entry.onCreated?.(id)
              setEntries((e) => e.map((x) => (x.key === entry.key ? { ...x, id } : x)))
            }}
            onClose={() => {
              api.remove(entry.key)
              entry.onClose?.()
            }}
            opener={entry.opener}
          />
        )
      })}
    </RecordStackContext.Provider>
  )
}
