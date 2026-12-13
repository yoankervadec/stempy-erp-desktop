import { useCallback, useEffect, useState } from 'react'

/** Longer than any slide: a pane is taken away even if its animation never ends. */
const EXIT_FALLBACK_MS = 400

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A pane that slides in and out (the filter pane, the FactBoxes): it stays mounted
 * while it slides out, and slides only when the user opens or closes it, not when
 * its page opens. `anim` goes on the pane as `data-anim` (its CSS has the
 * keyframes), and `done` on its `onAnimationEnd`.
 */
export function usePresence(open: boolean): {
  mounted: boolean
  anim: 'enter' | 'exit' | undefined
  done: () => void
} {
  const [shown, setShown] = useState(open)
  const [changed, setChanged] = useState(false)
  const [exiting, setExiting] = useState(false)
  if (shown !== open) {
    setShown(open)
    setChanged(true)
    setExiting(!open && !reducedMotion())
  }
  useEffect(() => {
    if (!exiting) return
    const timer = setTimeout(() => setExiting(false), EXIT_FALLBACK_MS)
    return () => clearTimeout(timer)
  }, [exiting])
  const done = useCallback(() => setExiting(false), [])
  return {
    mounted: open || exiting,
    anim: !changed ? undefined : open ? 'enter' : 'exit',
    done
  }
}
