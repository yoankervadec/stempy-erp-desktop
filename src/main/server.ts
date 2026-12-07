import { readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { ConnectResult, ServerInfo } from '../shared/bridge'
import { log } from './log'
import { resolveServerInput } from './serverAddress'

/**
 * The server this installation talks to. One app serves every customer, each with
 * a server of its own: the user names it at first launch (a company code or an
 * address), and it is kept in the app's data folder.
 *
 * Not packaged (development, e2e), .env's MAIN_VITE_SERVER_URL stands in until a
 * server is chosen; a packaged app has no built-in server.
 */

/** Long enough for a slow network, short enough not to leave the user waiting. */
const PROBE_TIMEOUT_MS = 10_000

let current: string | null = null

function file(): string {
  return join(app.getPath('userData'), 'server.json')
}

/** Reads the chosen server. Called once at startup, before any window. */
export function loadServer(): void {
  try {
    const stored = JSON.parse(readFileSync(file(), 'utf8')) as { url?: unknown } | null
    if (typeof stored?.url === 'string') {
      const resolved = resolveServerInput(stored.url)
      if ('url' in resolved) current = resolved.url
    }
  } catch {
    // None chosen yet (or an unreadable file): the connect screen asks.
  }
  const fromEnv = import.meta.env.MAIN_VITE_SERVER_URL
  if (!current && !app.isPackaged && fromEnv) current = fromEnv.replace(/\/+$/, '')
  log('info', 'server', current ?? 'none chosen')
}

/** The server's base address, or null before one is chosen. */
export function serverUrl(): string | null {
  return current
}

export function serverInfo(): ServerInfo | null {
  return current ? { url: current } : null
}

/** The reason fetch gave up, as a Node error code (ENOTFOUND...) when there is one. */
function causeCode(e: unknown): string | undefined {
  const cause = e instanceof Error ? e.cause : undefined
  return (cause as { code?: string } | undefined)?.code
}

/**
 * Whether a Stempy server answers at that address: GET /health/live, public,
 * answers 200 {"status":"UP"}.
 */
async function probe(url: string): Promise<'unknownHost' | 'unreachable' | 'notStempy' | null> {
  try {
    const res = await fetch(`${url}/health/live`, {
      headers: { Accept: 'application/json' },
      // A redirect would lead somewhere else than the address the user gave.
      redirect: 'manual',
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
    })
    const body = (await res.json().catch(() => null)) as { status?: unknown } | null
    if (res.status === 200 && body?.status === 'UP') return null
    log('warn', 'server', `${url}: not a Stempy server (${res.status})`)
    return 'notStempy'
  } catch (e) {
    const code = causeCode(e)
    log('warn', 'server', `${url}: no answer (${code ?? (e as Error).name})`)
    return code === 'ENOTFOUND' ? 'unknownHost' : 'unreachable'
  }
}

/**
 * Resolves what the user typed, checks that a Stempy server answers there, and
 * keeps it. The caller makes sure no one is signed in.
 */
export async function connect(input: string): Promise<ConnectResult> {
  const resolved = resolveServerInput(input)
  if ('failure' in resolved) return { server: null, failure: resolved.failure }
  const { url, fromCode } = resolved
  const failure = await probe(url)
  if (failure === 'unknownHost' || (failure === 'notStempy' && fromCode)) {
    // A code with no server: no DNS name, or the shared front door answering for no one.
    return { server: null, failure: fromCode ? 'unknownCode' : 'unreachable', url }
  }
  if (failure) return { server: null, failure, url }

  const path = file()
  await mkdir(join(path, '..'), { recursive: true })
  // Written aside, then renamed: a crash never leaves half a file.
  await writeFile(`${path}.tmp`, JSON.stringify({ url }), 'utf8')
  await rename(`${path}.tmp`, path)
  current = url
  log('info', 'server', `chose ${url}`)
  return { server: { url } }
}
