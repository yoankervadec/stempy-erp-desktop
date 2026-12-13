import { app, BrowserWindow, clipboard, dialog, ipcMain, shell, type WebContents } from 'electron'
import { arch, release } from 'os'
import {
  IPC,
  isDiagnosticsContext,
  MAX_DIAGNOSTICS_NOTE,
  type DiagnosticsContext
} from '../shared/bridge'
import { describeError, log, logFilePath, recentFailures, recentLines } from './log'
import { installId } from './machine'
import { serverUrl } from './server'
import { fromOurRenderer, posSummary, sessionSummary, workstationSummary } from './session'

/**
 * "Copy Diagnostics": what someone helping the user needs to find a problem, as
 * plain text on the clipboard. The app and the system, the server, who is signed
 * in, each window's page, the last failed requests (their ids are in the server's
 * log) and the last lines of the app's log. Never a token, a password, a device
 * key or a record's data. The install id is not a secret: it names this
 * installation, as a paired workstation shows it.
 */

const contexts = new Map<number, DiagnosticsContext>()

/** A window's page, from its URL: its kind and its route (the hash). */
function describeWindow(contents: WebContents): string {
  let kind = 'main'
  let route = '/'
  try {
    const url = new URL(contents.getURL())
    kind = url.searchParams.get('window') ?? 'main'
    route = url.hash.replace(/^#/, '') || '/'
  } catch {
    // An empty URL while it loads.
  }
  // The route's path only: a list's search or a report's parameters stay out.
  const path = route.split('?')[0]
  const c = contexts.get(contents.id)
  const state = c
    ? `api ${c.apiVersion ?? '-'}, company ${c.company ?? '-'}, language ${c.language ?? '-'}, zoom ${Math.round(c.zoom * 100)} %, ${c.density}`
    : 'signed out or loading'
  return `${kind.padEnd(5)} ${path}  (${state})`
}

/** The diagnostics, as text. */
export function diagnosticsText(note?: string): string {
  const lines: string[] = []
  lines.push(`Stempy ERP diagnostics, ${new Date().toISOString()}`)
  lines.push('')
  if (note) {
    lines.push('Note:')
    lines.push(...note.split(/\r?\n/).map((l) => `  ${l}`))
    lines.push('')
  }
  lines.push(`App:      ${app.getVersion()}${app.isPackaged ? '' : ' (development)'}`)
  lines.push(
    `Runtime:  Electron ${process.versions.electron}, Chrome ${process.versions.chrome}, Node ${process.versions.node}`
  )
  lines.push(
    `System:   ${process.platform} ${process.getSystemVersion()} (${release()}), ${arch()}, locale ${app.getLocale()}`
  )
  lines.push(`Install:  ${installId()}`)
  lines.push(`Server:   ${serverUrl() ?? 'none chosen'}`)
  lines.push(`Session:  ${sessionSummary()}`)
  // Paired or not, and to which row: never the device key.
  lines.push(`Paired:   ${workstationSummary()}`)
  lines.push(`POS:      ${posSummary()}`)
  lines.push(`Log file: ${logFilePath() ?? 'none'}`)
  lines.push('')
  lines.push('Windows:')
  const windows = BrowserWindow.getAllWindows()
  if (windows.length === 0) lines.push('  none')
  for (const w of windows) lines.push(`  ${describeWindow(w.webContents)}`)
  lines.push('')
  const failures = recentFailures()
  lines.push(`Last failed requests (${failures.length}):`)
  if (failures.length === 0) lines.push('  none')
  for (const f of failures) {
    const status = f.status === 0 ? 'unreachable' : String(f.status)
    lines.push(
      `  ${f.at} ${f.method} ${f.path} ${status} ${f.requestId}${f.code ? ` ${f.code}` : ''}`
    )
  }
  lines.push('')
  lines.push('Last log lines:')
  for (const l of recentLines(60)) lines.push(`  ${l.replace(/\n$/, '')}`)
  return lines.join('\n') + '\n'
}

/** Copies the diagnostics to the clipboard. */
export function copyDiagnostics(note?: string): void {
  clipboard.writeText(diagnosticsText(note))
  log('info', 'diagnostics', 'copied')
}

/** Shows the log file in Finder / Explorer. */
export function showLogFile(): void {
  const path = logFilePath()
  if (path) shell.showItemInFolder(path)
}

/**
 * Logs what goes wrong in a window: its errors (console.error, uncaught exceptions
 * and rejections all reach the console), a crash, a hang.
 */
export function watchWindow(window: BrowserWindow): void {
  const contents = window.webContents
  const id = contents.id
  contents.on('console-message', (event) => {
    if (event.level !== 'error') return
    const where = event.sourceId ? ` (${event.sourceId.split('/').pop()}:${event.lineNumber})` : ''
    log('error', 'renderer', `${event.message}${where}`)
  })
  contents.on('render-process-gone', (_, details) => {
    log('error', 'renderer', `process gone: ${details.reason} (exit code ${details.exitCode})`)
  })
  contents.on('did-fail-load', (_, code, description, url) => {
    log('error', 'renderer', `failed to load ${url}: ${description} (${code})`)
  })
  window.on('unresponsive', () => log('warn', 'window', 'not responding'))
  window.on('responsive', () => log('info', 'window', 'responding again'))
  window.on('closed', () => contexts.delete(id))
}

/** Errors of the main process itself. */
export function watchMainProcess(): void {
  // A listener replaces Electron's own error box: logged, then shown as Electron would.
  process.on('uncaughtException', (e) => {
    log('error', 'main', describeError(e))
    dialog.showErrorBox('A JavaScript error occurred in the main process', describeError(e))
  })
  process.on('unhandledRejection', (e) => log('error', 'main', describeError(e)))
  app.on('child-process-gone', (_, details) => {
    log(
      'error',
      'main',
      `${details.type} process gone: ${details.reason} (exit code ${details.exitCode})`
    )
  })
}

export function registerDiagnosticsIpc(isTrusted: (url: string) => boolean): void {
  ipcMain.on(IPC.diagnosticsContext, (event, context: unknown) => {
    if (!isTrusted(event.senderFrame?.url ?? '')) return
    if (context === null) contexts.delete(event.sender.id)
    else if (isDiagnosticsContext(context)) contexts.set(event.sender.id, context)
  })
  ipcMain.handle(IPC.diagnosticsCopy, (event, note: unknown) => {
    fromOurRenderer(event, isTrusted)
    const text =
      typeof note === 'string' && note.length > 0 ? note.slice(0, MAX_DIAGNOSTICS_NOTE) : undefined
    copyDiagnostics(text)
  })
}
