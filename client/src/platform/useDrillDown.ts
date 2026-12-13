import { useRouter } from '@tanstack/react-router'
import { useCallback } from 'react'
import type { Link } from '../api/types'
import { useRecordStack } from '../record/recordStackContext'
import { resolveLink, targetPath, type LinkContext, type LinkTarget } from './drillDown'
import { useMeta } from './meta'
import { openWindow } from './windowKind'

export interface DrillDown {
  /** The link filled in, or null when it leads nowhere (not clickable). */
  resolve: (link: Link | null | undefined, ctx: LinkContext) => LinkTarget | null
  /**
   * Opens a target: a record over what is open, a report or a list as a page.
   * `newWindow` (Cmd+click, Ctrl+click): in a window of its own.
   */
  open: (target: LinkTarget, options?: { newWindow?: boolean }) => void
}

/** Drill-downs, Navigate, FactBoxes and cues: what a link opens, and opening it. */
export function useDrillDown(): DrillDown {
  const meta = useMeta()
  const stack = useRecordStack()
  const router = useRouter()
  const resolve = useCallback<DrillDown['resolve']>(
    (link, ctx) => resolveLink(link, ctx, meta),
    [meta]
  )
  const open = useCallback<DrillDown['open']>(
    (target, options) => {
      // A record opens over what is open (in its own window on Cmd+click).
      if (target.kind === 'record' && stack && !options?.newWindow) {
        stack.open(target.resource, target.id)
        return
      }
      const path = targetPath(target, meta)
      if (options?.newWindow) openWindow(path, 'app')
      // The router's path and query string as one: its own search parsing reads it.
      else router.history.push(path)
    },
    [meta, stack, router]
  )
  return { resolve, open }
}
