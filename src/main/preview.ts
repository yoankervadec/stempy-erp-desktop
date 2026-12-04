import { BrowserWindow, shell } from 'electron'
import { pathToFileURL } from 'url'
import { log } from './log'

/**
 * A PDF in a window of its own: Chromium's viewer, with its toolbar (print,
 * save, zoom, pages). The window is a plain viewer: no preload, no bridge, no
 * other page; it is titled with the file's name and placed over the window
 * that asked.
 */
export function openPdfPreview(path: string, name: string, parent: BrowserWindow | null): void {
  const url = pathToFileURL(path).toString()
  const bounds = parent?.getBounds()
  const width = 900
  const height = Math.min(1100, bounds ? bounds.height : 1000)
  const window = new BrowserWindow({
    width,
    height,
    ...(bounds
      ? {
          x: Math.round(bounds.x + (bounds.width - width) / 2),
          y: bounds.y + Math.max(0, Math.round((bounds.height - height) / 2))
        }
      : {}),
    minWidth: 480,
    minHeight: 400,
    title: name,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      // Chromium's PDF viewer is a plugin.
      plugins: true
    }
  })
  // The viewer would set the title from the PDF's own; the file's name says more.
  window.on('page-title-updated', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler((details) => {
    // A link inside the PDF: the system browser, never a window of the app.
    if (/^https?:\/\//.test(details.url)) void shell.openExternal(details.url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, target) => {
    if (target !== url) event.preventDefault()
  })
  log('info', 'window', 'opened a PDF preview')
  void window.loadURL(url)
}
