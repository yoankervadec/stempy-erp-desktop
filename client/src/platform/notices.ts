import { useCallback } from 'react'
import { usePreference } from './preferences'

const NONE: string[] = []

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((x) => typeof x === 'string')
}

/**
 * Warnings the user chose not to see again, as "<resource>:<code>" (an invoice's
 * PRICE_IN_OTHER_CURRENCY), with the user's preferences. Errors are never hidden.
 */
export function useHiddenNotices(): {
  hidden: string[]
  hide: (key: string) => void
  showAll: () => void
} {
  const [hidden, setHidden] = usePreference('notices.hidden', NONE, isStringList)
  const hide = useCallback(
    (key: string) => setHidden((list) => (list.includes(key) ? list : [...list, key])),
    [setHidden]
  )
  const showAll = useCallback(() => setHidden(undefined), [setHidden])
  return { hidden, hide, showAll }
}
