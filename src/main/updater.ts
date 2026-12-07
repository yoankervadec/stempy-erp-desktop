import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { autoUpdater } from 'electron-updater'
import { IPC, type UpdateState } from '../shared/bridge'
import { log } from './log'
import { fromOurRenderer } from './session'

/**
 * The app's own updates, from the GitHub Releases of the desktop repository
 * (electron-builder.yml `publish`; the build writes where to look into the app as
 * app-update.yml). A published release's version, newer than this one, is
 * downloaded in the background and installed on the next quit, or at once when
 * the user restarts from the "Restart to update" button. A draft release is never
 * seen. On macOS this needs the app signed (it is) and the release's zip.
 *
 * Off when not packaged (development, e2e): there is nothing to replace.
 */

/** Often enough that an app left open all week still updates. */
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000
/** After startup, so the first check does not slow the first screen. */
const FIRST_CHECK_AFTER_MS = 10_000

let state: UpdateState = { status: 'idle' }
const listeners: ((state: UpdateState) => void)[] = []

function setState(next: UpdateState): void {
  state = next
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(IPC.updatesChanged, state)
  }
  for (const l of listeners) l(state)
}

export function updateState(): UpdateState {
  return state
}

/** Called after the state changes (the menu shows "Restart to Update"). */
export function onUpdateChange(listener: (state: UpdateState) => void): void {
  listeners.push(listener)
}

function enabled(): boolean {
  return app.isPackaged
}

export function startUpdates(): void {
  if (!enabled()) {
    log('info', 'update', 'off: not packaged')
    return
  }
  autoUpdater.logger = {
    info: (m) => log('info', 'update', String(m)),
    warn: (m) => log('warn', 'update', String(m)),
    error: (m) => log('error', 'update', String(m))
  }
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('update-available', (info) => {
    if (state.status !== 'ready') setState({ status: 'downloading', version: info.version })
  })
  autoUpdater.on('update-downloaded', (info) => {
    setState({ status: 'ready', version: info.version })
  })
  // The updater's logger has already written the error.
  autoUpdater.on('error', () => {
    // A failed download is tried again at the next check.
    if (state.status === 'downloading') setState({ status: 'idle' })
  })
  setTimeout(() => void checkForUpdatesQuietly(), FIRST_CHECK_AFTER_MS)
  setInterval(() => void checkForUpdatesQuietly(), CHECK_EVERY_MS)
}

/** What a check found, for "Check for Updates...". */
export type CheckOutcome =
  | { kind: 'off' }
  | { kind: 'upToDate'; version: string }
  | { kind: 'downloading'; version: string }
  | { kind: 'ready'; version: string }
  | { kind: 'failed' }

export async function checkForUpdates(): Promise<CheckOutcome> {
  if (!enabled()) return { kind: 'off' }
  if (state.status === 'ready') return { kind: 'ready', version: state.version }
  try {
    const result = await autoUpdater.checkForUpdates()
    if (!result?.isUpdateAvailable) return { kind: 'upToDate', version: app.getVersion() }
    // "ready" when a download finished meanwhile; state changes through the events.
    const now = updateState()
    return now.status === 'ready'
      ? { kind: 'ready', version: now.version }
      : { kind: 'downloading', version: result.updateInfo.version }
  } catch (e) {
    log('warn', 'update', `check failed: ${e instanceof Error ? e.message : String(e)}`)
    return { kind: 'failed' }
  }
}

/** A check nobody waits for: its outcome only shows if there is an update. */
export async function checkForUpdatesQuietly(): Promise<void> {
  await checkForUpdates()
}

/** Quits and installs the downloaded update; the new version starts. */
export function installUpdate(): void {
  if (state.status !== 'ready') return
  log('info', 'update', `restarting to install ${state.version}`)
  // isSilent (Windows): no installer window; isForceRunAfter: start the new version.
  autoUpdater.quitAndInstall(true, true)
}

const TEXTS = {
  en: {
    upToDate: (v: string) => `Stempy ERP ${v} is the latest version.`,
    downloading: (v: string) => `Version ${v} is downloading.`,
    downloadingDetail: 'You will be asked to restart once it is ready.',
    ready: (v: string) => `Version ${v} is ready.`,
    readyDetail: 'Restart Stempy ERP to install it.',
    restart: 'Restart Now',
    later: 'Later',
    failed: 'Could not check for updates.',
    failedDetail: 'Check your internet connection, then try again. The log file has the details.',
    off: 'Updates are off: this copy of Stempy ERP is not an installed one.',
    ok: 'OK'
  },
  fr: {
    upToDate: (v: string) => `Stempy ERP ${v} est la version la plus récente.`,
    downloading: (v: string) => `La version ${v} est en cours de téléchargement.`,
    downloadingDetail: 'Il vous sera proposé de redémarrer une fois prête.',
    ready: (v: string) => `La version ${v} est prête.`,
    readyDetail: "Redémarrez Stempy ERP pour l'installer.",
    restart: 'Redémarrer',
    later: 'Plus tard',
    failed: 'Impossible de rechercher des mises à jour.',
    failedDetail:
      'Vérifiez votre connexion Internet, puis réessayez. Le fichier journal donne les détails.',
    off: "Les mises à jour sont désactivées : cette copie de Stempy ERP n'est pas une copie installée.",
    ok: 'OK'
  }
} as const

/** "Check for Updates..." from the menu: checks, then says what it found. */
export async function checkForUpdatesWithDialog(language: 'fr' | 'en'): Promise<void> {
  const t = TEXTS[language]
  const outcome = await checkForUpdates()
  const window = BrowserWindow.getFocusedWindow()
  const show = (options: Electron.MessageBoxOptions): Promise<Electron.MessageBoxReturnValue> =>
    window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options)
  switch (outcome.kind) {
    case 'ready': {
      const { response } = await show({
        type: 'info',
        message: t.ready(outcome.version),
        detail: t.readyDetail,
        buttons: [t.restart, t.later],
        defaultId: 0,
        cancelId: 1
      })
      if (response === 0) installUpdate()
      return
    }
    case 'downloading':
      await show({
        type: 'info',
        message: t.downloading(outcome.version),
        detail: t.downloadingDetail,
        buttons: [t.ok]
      })
      return
    case 'upToDate':
      await show({ type: 'info', message: t.upToDate(outcome.version), buttons: [t.ok] })
      return
    case 'failed':
      await show({ type: 'warning', message: t.failed, detail: t.failedDetail, buttons: [t.ok] })
      return
    case 'off':
      await show({ type: 'info', message: t.off, buttons: [t.ok] })
  }
}

export function registerUpdateIpc(isTrusted: (url: string) => boolean): void {
  ipcMain.handle(IPC.updatesGet, (event) => {
    fromOurRenderer(event, isTrusted)
    return state
  })
  ipcMain.handle(IPC.updatesCheck, (event) => {
    fromOurRenderer(event, isTrusted)
    return checkForUpdatesQuietly()
  })
  ipcMain.handle(IPC.updatesInstall, (event) => {
    fromOurRenderer(event, isTrusted)
    installUpdate()
  })
}
