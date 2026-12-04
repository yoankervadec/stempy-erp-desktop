import { useBlocker } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { hasUnsaved, saveUnsaved, setUnsavedAsker, settleUnsaved } from '../platform/unsaved'
import { useText } from '../platform/useText'
import { ConfirmDialog } from './ConfirmDialog'

/**
 * Keeps changes from being lost when what is on screen goes away:
 * - another page (any route change: menu, back / forward, a link, the command
 *   bar): what is pending is saved first, and the move waits for it; what cannot
 *   be saved is given up only if the user says so;
 * - the window closing or reloading: the browser's "leave?" question (the main
 *   process asks it natively), and what can be saved is saved meanwhile.
 * Company, language and sign-out ask the same way (platform/SessionProvider.tsx).
 * Renders the question.
 */
export function UnsavedGuardHost(): React.JSX.Element {
  const t = useText()
  const [asking, setAsking] = useState(false)
  const answer = useRef<((giveUp: boolean) => void) | null>(null)

  useEffect(() => {
    setUnsavedAsker(
      () =>
        new Promise<boolean>((resolve) => {
          answer.current = resolve
          setAsking(true)
        })
    )
    return () => setUnsavedAsker(null)
  }, [])

  const reply = (giveUp: boolean): void => {
    setAsking(false)
    answer.current?.(giveUp)
    answer.current = null
  }

  useBlocker({
    // The query string alone (a report run, a list's state): the page stays.
    shouldBlockFn: async ({ current, next }) =>
      current.pathname !== next.pathname && !(await settleUnsaved()),
    enableBeforeUnload: () => {
      if (!hasUnsaved()) return false
      // The user may stay: what can be saved is on its way.
      saveUnsaved()
      return true
    }
  })

  return (
    <ConfirmDialog
      opened={asking}
      title={t('discardTitle')}
      confirmLabel={t('discard')}
      danger
      // Asked over the record modals it is about.
      zIndex={1000}
      onConfirm={() => reply(true)}
      onCancel={() => reply(false)}
    >
      {t('discardBody')}
    </ConfirmDialog>
  )
}
