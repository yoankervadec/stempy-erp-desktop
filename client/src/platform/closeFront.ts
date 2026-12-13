import { isAnyModalOpen, onModalStackChange } from './modalStack'

/**
 * File > Close (Cmd+W, Ctrl+W) closes what is in front in the window: the command bar,
 * else the front record or dialog (as Escape does, saving first), else the window
 * itself. The main process decides which from what this window tells it.
 */
/** The open command bar's close, or null. */
let closeCommandBar: (() => void) | null = null

function report(): void {
  window.stempy.window.setLayerOpen(closeCommandBar !== null || isAnyModalOpen())
}

/** The command bar opened (with how to close it) or closed (null). */
export function reportCommandBar(close: (() => void) | null): void {
  closeCommandBar = close
  report()
}

/**
 * Closes the front one: the command bar (above every modal), else the front modal as
 * Escape from outside any field does (never a dropdown first).
 */
function closeFront(): void {
  if (closeCommandBar) {
    closeCommandBar()
    return
  }
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })
  )
}

/** Listens for the menu's command and keeps the main process told. Once per window. */
export function installCloseFront(): void {
  onModalStackChange(report)
  window.stempy.menu.onCommand((command) => {
    if (command === 'closeFront') closeFront()
  })
  report()
}
