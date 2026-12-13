import { app, dialog, ipcMain, shell, BrowserWindow, net, protocol } from 'electron'
import { join, normalize, relative, isAbsolute } from 'path'
import { pathToFileURL } from 'url'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
// A PNG: Electron reads no SVG. Made from icon.svg by npm run icons.
import icon from '../../resources/icon.png?asset'
import { IPC, isWindowPath, type WindowKind } from '../shared/bridge'
import {
  copyDiagnostics,
  registerDiagnosticsIpc,
  showLogFile,
  watchMainProcess,
  watchWindow
} from './diagnostics'
import { removeOldTempFolders } from './download'
import { log, openLog } from './log'
import { loadMachine } from './machine'
import { loadServer } from './server'
import { installMenu } from './menu'
import {
  chromeLanguage,
  fromOurRenderer,
  isSignedIn,
  onSessionChange,
  registerSessionIpc,
  restoreSession
} from './session'
import {
  checkForUpdatesWithDialog,
  installUpdate,
  onUpdateChange,
  registerUpdateIpc,
  startUpdates,
  updateState
} from './updater'
import { initialWindowBounds, trackWindowState } from './windowState'
import { hasLayerOpen, setLayerOpen } from './windowLayers'

/**
 * electron-builder.yml's appId. Windows groups the app's windows, taskbar pins
 * and notifications under it (the installer's shortcuts carry the same id).
 */
const APP_ID = 'com.lesconstructionssapete.stempyerpdesktop'

/** Production: the renderer is served from app://stempy, a stable origin with a strict CSP. */
const APP_SCHEME = 'app'
const APP_ORIGIN = `${APP_SCHEME}://stempy`
const RENDERER_DIR = join(__dirname, '../renderer')

/** Development: electron-vite's dev server. */
const DEV_URL = is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined

/** Protocol and host, not URL.origin: Node gives "null" as the origin of a custom scheme. */
function site(url: string): string {
  const u = new URL(url)
  return `${u.protocol}//${u.host}`
}

const RENDERER_SITE = site(DEV_URL ?? APP_ORIGIN)

function isTrustedUrl(url: string): boolean {
  try {
    return site(url) === RENDERER_SITE
  } catch {
    return false
  }
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  // Mantine writes inline styles.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  // The renderer talks to the server only through the main process.
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'"
].join('; ')

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

function serveRenderer(): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url)
    if (url.host !== 'stempy') return new Response('Not found', { status: 404 })
    const file = normalize(join(RENDERER_DIR, decodeURIComponent(url.pathname)))
    const rel = relative(RENDERER_DIR, file)
    if (rel.startsWith('..') || isAbsolute(rel)) return new Response('Not found', { status: 404 })
    const response = await net.fetch(pathToFileURL(file).toString())
    const headers = new Headers(response.headers)
    if (file.endsWith('.html')) headers.set('Content-Security-Policy', CSP)
    return new Response(response.body, { status: response.status, headers })
  })
}

/** The app's header band: its height and color (theme forest-8), drawn as the title bar. */
const TITLE_BAR_HEIGHT = 36
const TITLE_BAR_COLOR = '#255a3c'

/**
 * No native title bar: the renderer's header band is the title bar. macOS keeps
 * its traffic lights, placed inside the band; Windows and Linux get the window
 * buttons drawn over its right end in the band's color.
 */
function titleBarOptions(): Electron.BrowserWindowConstructorOptions {
  if (process.platform === 'darwin') {
    return { titleBarStyle: 'hidden', trafficLightPosition: { x: 12, y: 12 } }
  }
  return {
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: TITLE_BAR_COLOR,
      symbolColor: '#ffffff',
      height: TITLE_BAR_HEIGHT
    }
  }
}

/**
 * A window of the app. The main one opens as it was left. Another app window is
 * the whole app on a page; a table window is one list alone, in a plain native
 * frame titled with the list's name; its page keeps it above the other windows
 * while the user's pin says so (window.setOnTop). All share the session (it lives here).
 */
function createWindow(kind: WindowKind = 'main', path?: string): void {
  const size =
    kind === 'main'
      ? initialWindowBounds()
      : kind === 'table'
        ? { width: 1000, height: 650 }
        : { width: 1280, height: 800 }
  const mainWindow = new BrowserWindow({
    ...size,
    ...(kind === 'table' ? {} : titleBarOptions()),
    minWidth: kind === 'table' ? 480 : 900,
    minHeight: kind === 'table' ? 320 : 600,
    show: false,
    autoHideMenuBar: true,
    title: 'Stempy ERP',
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false
    }
  })

  if (kind === 'main') trackWindowState(mainWindow)
  watchWindow(mainWindow)
  log('info', 'window', `opened ${kind}${path ? ` ${path.split('?')[0]}` : ''}`)
  mainWindow.on('ready-to-show', () => mainWindow.show())

  // Links to the outside open in the system browser; nothing opens inside the app.
  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (/^https?:\/\//.test(details.url)) shell.openExternal(details.url)
    return { action: 'deny' }
  })
  // The renderer refuses to unload while there are unsaved changes (its route
  // blockers). Electron would then silently refuse to close or quit: ask instead.
  mainWindow.webContents.on('will-prevent-unload', (event) => {
    const fr = chromeLanguage() === 'fr'
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'question',
      buttons: fr ? ['Quitter', 'Rester'] : ['Leave', 'Stay'],
      defaultId: 1,
      cancelId: 1,
      message: fr ? 'Des modifications ne sont pas enregistrées.' : 'There are unsaved changes.',
      detail: fr ? 'Quitter sans les enregistrer?' : 'Leave without saving them?'
    })
    if (choice === 0) event.preventDefault()
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedUrl(url)) event.preventDefault()
  })

  // The kind in the query string, the page in the hash (the renderer's router).
  const query = kind === 'main' ? '' : `?window=${kind}`
  const hash = path ? `#${path}` : ''
  mainWindow.loadURL(`${DEV_URL ?? `${APP_ORIGIN}/index.html`}${query}${hash}`)
}

/**
 * The page's zoom changed: the header band is TITLE_BAR_HEIGHT x zoom tall now, so
 * the window's own controls move to stay centered in it (a table window keeps its
 * native frame).
 */
function fitTitleBar(window: BrowserWindow, zoom: number): void {
  const height = Math.round(TITLE_BAR_HEIGHT * zoom)
  if (process.platform === 'darwin') {
    window.setWindowButtonPosition({ x: 12, y: Math.round(12 + (height - TITLE_BAR_HEIGHT) / 2) })
  } else {
    window.setTitleBarOverlay({ color: TITLE_BAR_COLOR, symbolColor: '#ffffff', height })
  }
}

function registerWindowIpc(): void {
  ipcMain.on(IPC.displayZoom, (event, zoom: unknown) => {
    if (!isTrustedUrl(event.senderFrame?.url ?? '')) return
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window || typeof zoom !== 'number' || !(zoom >= 0.5 && zoom <= 2)) return
    if (new URL(event.sender.getURL()).searchParams.get('window') === 'table') return
    fitTitleBar(window, zoom)
  })
  // A table window's pin: only a table window may float above the others.
  ipcMain.on(IPC.windowOnTop, (event, onTop: unknown) => {
    if (!isTrustedUrl(event.senderFrame?.url ?? '')) return
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window || typeof onTop !== 'boolean') return
    if (new URL(event.sender.getURL()).searchParams.get('window') !== 'table') return
    window.setAlwaysOnTop(onTop)
  })
  // What File > Close (Cmd+W) closes: the front record or dialog, else the window.
  ipcMain.on(IPC.windowLayer, (event, isOpen: unknown) => {
    if (!isTrustedUrl(event.senderFrame?.url ?? '') || typeof isOpen !== 'boolean') return
    const id = event.sender.id
    if (isOpen && !hasLayerOpen(id)) event.sender.once('destroyed', () => setLayerOpen(id, false))
    setLayerOpen(id, isOpen)
  })
  ipcMain.handle(IPC.windowOpen, (event, path: unknown, kind: unknown) => {
    fromOurRenderer(event, isTrustedUrl)
    if (!isWindowPath(path)) throw new Error('path must be an app route')
    if (kind !== 'app' && kind !== 'table') throw new Error('kind must be "app" or "table"')
    createWindow(kind, path)
  })
}

watchMainProcess()

/** A second launch of the app: its window in front comes forward (a new one if none is open). */
function showApp(): void {
  if (!app.isReady()) return
  const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  if (!window) return createWindow()
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

function ready(): void {
  electronApp.setAppUserModelId(APP_ID)
  // macOS ~/Library/Logs/<app>, Windows %APPDATA%\<app>\logs.
  openLog(app.getPath('logs'))
  log(
    'info',
    'app',
    `started ${app.getVersion()}${app.isPackaged ? '' : ' (development)'} on ${process.platform} ${process.getSystemVersion()}`
  )
  loadMachine()
  loadServer()
  void removeOldTempFolders()

  // F12 opens DevTools in development; Cmd/Ctrl+R is ignored in production.
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // No permission requests (camera, notifications...) are granted.
  app.on('web-contents-created', (_, contents) => {
    contents.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
  })

  if (!DEV_URL) serveRenderer()
  registerSessionIpc(isTrustedUrl)
  // "Stay signed in": checked while the first window loads; it asks for the session after.
  void restoreSession()
  registerWindowIpc()
  registerDiagnosticsIpc(isTrustedUrl)
  registerUpdateIpc(isTrustedUrl)
  // The menu follows the user's language and whether someone is signed in.
  const menu = (): void =>
    installMenu({
      language: chromeLanguage(),
      signedIn: isSignedIn(),
      dev: is.dev,
      update: updateState(),
      checkForUpdates: () => void checkForUpdatesWithDialog(chromeLanguage()),
      installUpdate,
      newWindow: () => createWindow('app', '/'),
      copyDiagnostics: () => {
        copyDiagnostics()
        BrowserWindow.getFocusedWindow()?.webContents.send(IPC.menuCommand, 'diagnosticsCopied')
      },
      showLogFile
    })
  menu()
  onSessionChange(menu)
  onUpdateChange(menu)
  createWindow()
  startUpdates()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
}

/**
 * One copy of the installed app: a second launch (its icon double-clicked while
 * it runs) brings the open one forward instead of starting a second session
 * beside it. Not in development, so e2e can run beside `npm run dev`.
 */
if (app.isPackaged && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showApp)
  app.whenReady().then(ready)
}

app.on('will-quit', () => log('info', 'app', 'quit'))

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
