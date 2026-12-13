import { getHotkeyHandler } from '@mantine/hooks'

/** macOS: "mod" is Cmd and Alt is Option. */
export const isMac = /Mac/.test(navigator.userAgent)

/** Cmd+click (Ctrl+click off a Mac): a link opens in a window of its own, as in a browser. */
export function isNewWindowClick(e: { metaKey: boolean; ctrlKey: boolean }): boolean {
  return isMac ? e.metaKey : e.ctrlKey
}

const NAMES: Record<string, string> = {
  mod: isMac ? 'Cmd' : 'Ctrl',
  ctrl: 'Ctrl',
  meta: isMac ? 'Cmd' : 'Meta',
  alt: isMac ? 'Option' : 'Alt',
  shift: 'Shift',
  delete: 'Delete',
  backspace: 'Backspace',
  enter: 'Enter',
  escape: 'Esc',
  arrowup: 'Up',
  arrowdown: 'Down',
  arrowleft: 'Left',
  arrowright: 'Right',
  pageup: 'Page Up',
  pagedown: 'Page Down',
  home: 'Home',
  end: 'End',
  insert: 'Insert'
}

/** Delete a record: Ctrl+Delete as in NAV; a Mac keyboard's Delete key is Backspace. */
export const DELETE_HOTKEY = isMac ? 'mod+backspace' : 'mod+delete'

/**
 * Document lines: insert a line below the current one, remove the current one.
 * Ctrl+Insert / Ctrl+Delete as in NAV; a Mac has no Insert key, and Cmd+Backspace
 * deletes text in a field, so Cmd+Shift+Enter / Cmd+Shift+Backspace there.
 */
export const LINE_INSERT_HOTKEY = isMac ? 'mod+shift+enter' : 'ctrl+insert'
export const LINE_DELETE_HOTKEY = isMac ? 'mod+shift+backspace' : 'ctrl+delete'

/** Back and forward through the pages: the browser keys of each system, as shown. */
export const BACK_HOTKEY = isMac ? 'mod+[' : 'alt+arrowleft'
export const FORWARD_HOTKEY = isMac ? 'mod+]' : 'alt+arrowright'

/**
 * Back (-1), forward (1) or neither (0). Matched on the physical key: "[" is
 * elsewhere on a French layout, and Option+Left moves by word in a text field
 * on a Mac (so the Mac keys are Cmd+[ and Cmd+]).
 */
export function historyStep(e: KeyboardEvent): -1 | 0 | 1 {
  if (isMac) {
    if (!e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return 0
    return e.code === 'BracketLeft' ? -1 : e.code === 'BracketRight' ? 1 : 0
  }
  if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return 0
  return e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
}

/** Typing in a field: keys that edit text there must keep doing so. */
export function isEditable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
}

/** A Mantine hotkey ("mod+n", "shift+f3") as the user reads it ("Ctrl+N", "Shift+F3"). */
export function formatHotkey(hotkey: string): string {
  return hotkey
    .split('+')
    .map((part) => NAMES[part] ?? part.toUpperCase())
    .join('+')
}

/**
 * Whether the event is this hotkey. Physical keys: Option+Q on a Mac types "œ",
 * and a French layout must not move the shortcuts.
 */
export function isHotkey(event: KeyboardEvent, hotkey: string): boolean {
  let hit = false
  getHotkeyHandler([
    [hotkey, () => (hit = true), { usePhysicalKeys: true, preventDefault: false }]
  ])(event)
  return hit
}

/**
 * Escape from a field whose dropdown is open (a select, a picker, a calendar) is
 * the dropdown's: it closes that first, and only the next one goes on to the form,
 * grid or modal around it. Mantine marks such a field as its modals read it.
 */
export function isDropdownEscape(e: { key: string; target: EventTarget | null }): boolean {
  if (e.key !== 'Escape' || !(e.target instanceof Element)) return false
  // An input only: a grid marks itself too, to keep Escape for its selection.
  return (
    e.target.getAttribute('aria-expanded') === 'true' ||
    (e.target instanceof HTMLInputElement &&
      e.target.getAttribute('data-mantine-stop-propagation') === 'true')
  )
}
