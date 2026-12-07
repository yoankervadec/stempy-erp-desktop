import { useEffect, useState } from 'react'
import type { UpdateState } from '../../../src/shared/bridge'

/** The app's own update, as the main process sees it (src/main/updater.ts). */
export function useUpdateState(): UpdateState {
  const [state, setState] = useState<UpdateState>({ status: 'idle' })
  useEffect(() => {
    let alive = true
    void window.stempy.updates
      .get()
      .then((s) => alive && setState(s))
      .catch(() => {})
    const unsubscribe = window.stempy.updates.onChanged(setState)
    return () => {
      alive = false
      unsubscribe()
    }
  }, [])
  return state
}
