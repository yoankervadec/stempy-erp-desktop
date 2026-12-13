import { isDropdownEscape } from './hotkeys'

/**
 * Escape in a field the user changed puts back the value it had when they entered it
 * (as in NAV), and that Escape does nothing else: the record or dialog stays open, and
 * the autosave on leaving has nothing to send. Unchanged, Escape goes on as before
 * (closes the front record or dialog). An open dropdown or calendar closes first.
 *
 * Mantine's modals hear Escape on the window in the capture phase, before the field
 * does: this listener is installed earlier still (once, before anything renders), so
 * it can keep a reverting Escape from them.
 */

/** The focused field: its element, and its revert (whether there was anything to undo). */
let focused: { el: Element; revert: () => boolean } | null = null

export function setFieldRevert(el: Element, revert: () => boolean): void {
  focused = { el, revert }
}

export function clearFieldRevert(el: Element): void {
  if (focused?.el === el) focused = null
}

/** The value as it was: the same, deeply (references, maps and lists included). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  const empty = (v: unknown): boolean => v === null || v === undefined || v === ''
  if (empty(a) && empty(b)) return true
  return JSON.stringify(a) === JSON.stringify(b)
}

export function installFieldRevert(): void {
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || e.isComposing || !focused || isDropdownEscape(e)) return
      if (!(e.target instanceof Node) || !focused.el.contains(e.target)) return
      if (!focused.revert()) return
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    true
  )
}
