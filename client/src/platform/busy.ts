import { useEffect } from 'react'

/**
 * The OS busy cursor while something the user asked for is on its way (a record or a
 * page that shows only once loaded). No progress bar: the cursor is the only cue.
 * Drawn by theme.css from `html[data-busy]`.
 */
let count = 0

function apply(): void {
  if (count > 0) document.documentElement.dataset.busy = ''
  else delete document.documentElement.dataset.busy
}

/** Starts a busy spell; call the answer once to end it. */
export function beginBusy(): () => void {
  count++
  apply()
  let ended = false
  return () => {
    if (ended) return
    ended = true
    count--
    apply()
  }
}

/** Busy while `busy` is true (and the component is mounted). */
export function useBusy(busy: boolean): void {
  useEffect(() => (busy ? beginBusy() : undefined), [busy])
}
