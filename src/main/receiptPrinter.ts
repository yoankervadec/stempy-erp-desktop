import { spawn as nodeSpawn } from 'child_process'
import { connect as nodeConnect, type Socket } from 'net'
import type { PrintOutcome } from '../shared/bridge'

/**
 * The receipt printer (API_GUIDE 13n, 13h): a pipe. The server writes the whole
 * ESC/POS job (accents, bold, barcode, cut, the drawer's kick) and names where it
 * goes; this hands the bytes on as they are and adds nothing.
 *
 * - `queue`: a print queue on this computer, given the bytes raw with
 *   `lp -d <queue> -o raw`, run without a shell (the name is data). macOS 26
 *   refuses to create a raw queue, so the queue has a driver; `-o raw` skips it.
 * - `address`: `host:port` (9100 when no port), a TCP connection the bytes are
 *   written to.
 */

/** Where the server says the bytes go: one of the two set. */
export interface PrinterTarget {
  queue: string | null
  address: string | null
}

/** A job may not be larger (a receipt is a few KB; the printer's buffer is 4 KB). */
export const MAX_JOB_BYTES = 1024 * 1024

/** lp or the connection gives up after this long. */
export const PRINT_TIMEOUT_MS = 20_000

/**
 * A queue name as the server takes it (API_GUIDE 13h: up to 127 letters, digits
 * and `_ . @ + -`), and never an option for lp ("-x").
 */
export function isQueueName(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9_.@+][A-Za-z0-9_.@+-]{0,126}$/.test(v)
}

/** "host:port", "host" (port 9100) or "[v6]:port"; null when it is none of those. */
export function parseAddress(v: unknown): { host: string; port: number } | null {
  if (typeof v !== 'string' || v.length > 255) return null
  const m = /^(?:\[([0-9A-Fa-f:.]+)\]|([A-Za-z0-9.-]+))(?::(\d{1,5}))?$/.exec(v)
  if (!m) return null
  const host = m[1] ?? m[2]
  const port = m[3] === undefined ? 9100 : Number(m[3])
  if (!host || port < 1 || port > 65535) return null
  return { host, port }
}

/**
 * The job in a print answer (`escpos` and `printer`): its bytes and where they
 * go. Null printer: the workstation has none (show `plain`). Null: nothing to
 * send (`escpos` null: a drawer opened by hand). Throws when the answer is not one
 * the server would send.
 */
export function printJobOf(body: unknown): { bytes: Buffer; printer: PrinterTarget | null } | null {
  const b = body as { escpos?: unknown; printer?: unknown } | null
  if (b?.escpos === null) return null
  if (typeof b?.escpos !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(b.escpos)) {
    throw new Error('The print answer has no escpos job')
  }
  const bytes = Buffer.from(b.escpos, 'base64')
  if (bytes.length > MAX_JOB_BYTES) throw new Error('The print job is too large')
  const p = b.printer as { queue?: unknown; address?: unknown } | null | undefined
  if (p == null) return { bytes, printer: null }
  const queue = typeof p.queue === 'string' ? p.queue : null
  const address = typeof p.address === 'string' ? p.address : null
  if ((queue === null) === (address === null)) {
    throw new Error('The print answer must name a queue or an address')
  }
  return { bytes, printer: { queue, address } }
}

/** What the sender uses from Node, replaced in tests. */
export interface PrinterIo {
  spawn: typeof nodeSpawn
  connect: (port: number, host: string) => Socket
  platform: NodeJS.Platform
  timeoutMs: number
}

const nodeIo: PrinterIo = {
  spawn: nodeSpawn,
  connect: (port, host) => nodeConnect({ port, host }),
  platform: process.platform,
  timeoutMs: PRINT_TIMEOUT_MS
}

/** Sends the bytes to the printer. Never throws: a failure is an outcome with its reason. */
export async function sendToPrinter(
  printer: PrinterTarget,
  bytes: Buffer,
  io: PrinterIo = nodeIo
): Promise<PrintOutcome> {
  if (printer.queue !== null) {
    const target = printer.queue
    if (!isQueueName(target)) return { status: 'failed', target, error: 'Not a print queue name' }
    if (io.platform === 'win32') {
      return { status: 'failed', target, error: 'Print queues are not supported on Windows yet' }
    }
    const error = await toQueue(target, bytes, io)
    return error === null
      ? { status: 'printed', via: 'queue', target }
      : { status: 'failed', target, error }
  }
  const target = printer.address ?? ''
  const at = parseAddress(target)
  if (!at) return { status: 'failed', target, error: 'Not a printer address' }
  const error = await toAddress(at.host, at.port, bytes, io)
  return error === null
    ? { status: 'printed', via: 'address', target }
    : { status: 'failed', target, error }
}

/** lp's stderr is kept up to this much, for the message. */
const MAX_STDERR = 4000

/** `lp -d <queue> -o raw`, the bytes on stdin. Null when lp exited 0 (queued), else why not. */
function toQueue(queue: string, bytes: Buffer, io: PrinterIo): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false
    let stderr = ''
    const done = (error: string | null): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(error)
    }
    const child = io.spawn('lp', ['-d', queue, '-o', 'raw'], {
      shell: false,
      stdio: ['pipe', 'ignore', 'pipe']
    })
    const timer = setTimeout(() => {
      child.kill()
      done('lp did not answer in time')
    }, io.timeoutMs)
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_STDERR) stderr += chunk.toString('utf8')
    })
    child.on('error', (e) => done(e.message))
    child.on('close', (code) =>
      done(code === 0 ? null : stderr.trim().slice(0, MAX_STDERR) || `lp exited with ${code}`)
    )
    // A closed stdin (lp gone) is reported by 'close' or 'error'.
    child.stdin?.on('error', () => undefined)
    child.stdin?.end(bytes)
  })
}

/** A TCP connection to the printer, the bytes written, closed. Null when all went out. */
function toAddress(
  host: string,
  port: number,
  bytes: Buffer,
  io: PrinterIo
): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false
    const done = (error: string | null): void => {
      if (settled) return
      settled = true
      resolve(error)
    }
    const socket = io.connect(port, host)
    socket.setTimeout(io.timeoutMs, () => {
      socket.destroy()
      done('The printer did not answer in time')
    })
    socket.on('connect', () => socket.end(bytes))
    socket.on('error', (e: Error & { code?: string }) => done(e.code ?? e.message))
    socket.on('close', (hadError) => done(hadError ? 'The connection failed' : null))
  })
}
