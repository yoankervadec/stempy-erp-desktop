import { useCallback, useEffect, useRef, useState } from 'react'
import { useUnsavedGuard } from './unsaved'

export interface Autosave {
  /** A write is running. */
  saving: boolean
  /** The last write's failure, while the changes it refused are still there. */
  error: unknown
  /** Saves what is pending now (closing a dialog). Answers whether nothing is left unsaved. */
  flush(): Promise<boolean>
  /** Forget a refusal (the caller dropped the changes, or will send them again on purpose). */
  clearError(): void
}

/**
 * Saves changes by themselves, shortly after they are made (screens that write a
 * set of changes in one call: a role's permissions, a membership). `pending` is
 * what a save would send now, or null when nothing changed; `write` sends it and,
 * on success, brings the screen up to what the server answered (so `pending`
 * becomes null). One write at a time: a change made while one runs is saved right
 * after it. A refused change is not sent again until it changes.
 */
export function useAutosave<T>(
  pending: T | null,
  write: (value: T) => Promise<void>,
  delay = 500
): Autosave {
  const key = pending == null ? null : JSON.stringify(pending)
  const latest = useRef({ key, pending, write })
  useEffect(() => {
    latest.current = { key, pending, write }
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const refused = useRef<string | null>(null)
  const inFlight = useRef<Promise<boolean> | null>(null)

  const run = useCallback((): Promise<boolean> => {
    // After the running write, again with whatever is pending then.
    if (inFlight.current) return inFlight.current.then(() => run())
    const attempt = (async (): Promise<boolean> => {
      for (;;) {
        const { key: sentKey, pending: sent, write: send } = latest.current
        if (sentKey == null || sent == null) return true
        if (sentKey === refused.current) return false
        setSaving(true)
        try {
          await send(sent)
          refused.current = null
          setError(null)
        } catch (e) {
          refused.current = sentKey
          setError(e)
          return false
        } finally {
          setSaving(false)
        }
        // Nothing new since it was sent: done. Otherwise the next round sends the rest.
        if (latest.current.key === sentKey) return true
      }
    })()
    inFlight.current = attempt.finally(() => {
      inFlight.current = null
    })
    return inFlight.current
  }, [])

  useEffect(() => {
    if (key == null || key === refused.current) return
    const timer = setTimeout(() => void run(), delay)
    return () => clearTimeout(timer)
  }, [key, delay, run])

  // Leaving the screen saves what is pending (or asks, if it was refused).
  useUnsavedGuard({ dirty: () => latest.current.key != null, save: run })

  const clearError = useCallback(() => {
    refused.current = null
    setError(null)
  }, [])

  return { saving, error: key != null ? error : null, flush: run, clearError }
}
