/**
 * Keyboard-first means the focus is always somewhere useful: never lost on the
 * page's body after a modal closes, a command runs or a page opens.
 */

/** What can take the focus for typing or moving. */
export const EDITABLE_INPUT =
  'input:not([type=hidden]):not([readonly]):not([disabled]), textarea:not([readonly]):not([disabled])'

/** Nothing has the focus: it is on the page's body (or nowhere). */
export function isFocusLost(): boolean {
  const active = document.activeElement
  return !active || active === document.body || active === document.documentElement
}

/**
 * Focuses a page's own target, marked data-page-focus: the element itself when it
 * takes the focus (a grid), else the first input inside it (a report's first
 * parameter). Answers whether something took it.
 */
export function focusPageTarget(root: ParentNode): boolean {
  const target = root.querySelector<HTMLElement>('[data-page-focus]')
  if (!target) return false
  const el = target.matches('[tabindex], input, textarea, select, button')
    ? target
    : target.querySelector<HTMLElement>(EDITABLE_INPUT)
  if (!el) return false
  el.focus({ preventScroll: true })
  return document.activeElement === el
}

/**
 * Something that held the focus closed (a record's modal): the focus goes back to
 * what had it when it opened, if that is still on screen and nothing else took
 * it. Mantine's own return does not run for a modal that unmounts as it closes.
 */
export function returnFocusTo(opener: Element | null): void {
  setTimeout(() => {
    if (!isFocusLost()) return
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
  }, 0)
}
