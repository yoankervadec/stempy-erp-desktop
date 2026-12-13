/**
 * The windows with a record, a dialog or the command bar open (their renderer says so):
 * File > Close (Cmd+W) closes the front one of those, not the window. Keyed by the
 * window's webContents id.
 */
const open = new Set<number>()

export function setLayerOpen(webContentsId: number, isOpen: boolean): void {
  if (isOpen) open.add(webContentsId)
  else open.delete(webContentsId)
}

export function hasLayerOpen(webContentsId: number): boolean {
  return open.has(webContentsId)
}
