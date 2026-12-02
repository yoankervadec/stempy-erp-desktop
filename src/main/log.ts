import { appendFileSync, mkdirSync, renameSync, rmSync, statSync } from 'fs'
import { join } from 'path'

/**
 * The app's log file, written by the main process: requests to the server (method,
 * path, status, time, request id; never a body, a query string or a token),
 * sign-ins, windows, and every error a window or the main process reports.
 *
 * main.log grows to MAX_BYTES, then becomes main.old.log and a new one starts: at
 * most two files. The last lines and the last failed requests are also kept in
 * memory for "Copy Diagnostics".
 */

export type LogLevel = 'info' | 'warn' | 'error'

/** A file grows to this size before it is rotated. */
export const MAX_BYTES = 1024 * 1024
/** One message is cut at this length (a long stack, a huge console message). */
export const MAX_MESSAGE = 4000
const RECENT_LINES = 200
const RECENT_FAILURES = 20

export const LOG_FILE = 'main.log'
export const OLD_LOG_FILE = 'main.old.log'

let dir: string | null = null
let size = 0
const recent: string[] = []

/** A request the server refused or could not answer. */
export interface FailedRequest {
  at: string
  method: string
  path: string
  status: number
  requestId: string
  /** The error body's code, or why the server could not be reached. */
  code?: string
}

const failures: FailedRequest[] = []

/** One line: time, level, scope, message (line breaks kept, indented, so a stack stays readable). */
export function formatLine(at: Date, level: LogLevel, scope: string, message: string): string {
  const text = message.length > MAX_MESSAGE ? `${message.slice(0, MAX_MESSAGE)}...` : message
  return `${at.toISOString()} ${level.toUpperCase().padEnd(5)} [${scope}] ${text.replace(/\r?\n/g, '\n    ')}\n`
}

/** Starts writing to `directory` (the OS's logs folder). Until then, lines are only kept in memory. */
export function openLog(directory: string): void {
  try {
    mkdirSync(directory, { recursive: true })
    dir = directory
    size = fileSize(join(directory, LOG_FILE))
  } catch {
    dir = null
  }
}

/** The log file's path, or null when there is none. */
export function logFilePath(): string | null {
  return dir ? join(dir, LOG_FILE) : null
}

function fileSize(path: string): number {
  try {
    return statSync(path).size
  } catch {
    return 0
  }
}

function rotate(directory: string): void {
  const old = join(directory, OLD_LOG_FILE)
  rmSync(old, { force: true })
  renameSync(join(directory, LOG_FILE), old)
  size = 0
}

export function log(level: LogLevel, scope: string, message: string): void {
  const line = formatLine(new Date(), level, scope, message)
  recent.push(line)
  if (recent.length > RECENT_LINES) recent.shift()
  if (!dir) return
  try {
    const bytes = Buffer.byteLength(line)
    if (size > 0 && size + bytes > MAX_BYTES) rotate(dir)
    // Synchronous: the line is on disk even if the app dies right after.
    appendFileSync(join(dir, LOG_FILE), line)
    size += bytes
  } catch {
    // A full disk or a removed folder must never break the app.
  }
}

/** Notes one answer from the server: logged, and kept among the failures when it failed. */
export function logRequest(
  method: string,
  path: string,
  status: number,
  ms: number,
  requestId: string,
  code?: string
): void {
  const failed = status === 0 || status >= 400
  const level: LogLevel = status === 0 || status >= 500 ? 'error' : failed ? 'warn' : 'info'
  const what = status === 0 ? 'unreachable' : String(status)
  log(level, 'http', `${method} ${path} ${what} ${ms}ms ${requestId}${code ? ` ${code}` : ''}`)
  if (!failed) return
  failures.push({ at: new Date().toISOString(), method, path, status, requestId, code })
  if (failures.length > RECENT_FAILURES) failures.shift()
}

/** The last lines written, oldest first. */
export function recentLines(count = 50): string[] {
  return recent.slice(-count)
}

/** The last failed requests, oldest first. */
export function recentFailures(): FailedRequest[] {
  return [...failures]
}

/** Error's message and stack, for a log line. */
export function describeError(e: unknown): string {
  if (e instanceof Error) return e.stack || `${e.name}: ${e.message}`
  return String(e)
}

/** Tests only: forgets the file and what is kept in memory. */
export function resetLogForTests(): void {
  dir = null
  size = 0
  recent.length = 0
  failures.length = 0
}
