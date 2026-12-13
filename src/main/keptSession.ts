import { safeStorage, app } from 'electron'
import { readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describeError, log } from './log'
import {
  accountTokenOf,
  readSessionFile,
  serializeSessionFile,
  SESSION_FILE,
  withAccountToken,
  type SessionFile
} from './sessionFile'

/**
 * "Stay signed in": the account token kept across restarts in session.json
 * (sessionFile.ts), encrypted with safeStorage (the OS keychain / DPAPI). Read and
 * written by the main process only; the token never reaches the renderer, the
 * log or the diagnostics. Without safeStorage nothing is kept.
 */

let file: SessionFile | null = null

function path(): string {
  return join(app.getPath('userData'), SESSION_FILE)
}

function current(): SessionFile {
  if (!file) {
    let text: string | null
    try {
      text = readFileSync(path(), 'utf8')
    } catch {
      text = null
    }
    file = readSessionFile(text)
  }
  return file
}

async function write(next: SessionFile): Promise<void> {
  file = next
  await mkdir(app.getPath('userData'), { recursive: true })
  await writeFile(`${path()}.tmp`, serializeSessionFile(next), { encoding: 'utf8', mode: 0o600 })
  await rename(`${path()}.tmp`, path())
}

/** Whether a token can be kept here at all (the keychain is there). */
export function canKeepSession(): boolean {
  return safeStorage.isEncryptionAvailable()
}

/** The account token kept for that server, read back; undefined if none or unreadable. */
export function keptAccountToken(serverUrl: string | null): string | undefined {
  const cipher = accountTokenOf(current(), serverUrl)
  if (cipher === undefined) return undefined
  try {
    return safeStorage.decryptString(Buffer.from(cipher, 'base64'))
  } catch (e) {
    log('warn', 'session', `the kept session cannot be read (${describeError(e)})`)
    return undefined
  }
}

/** Keeps the account token for that server. Never fails: at worst it is not kept. */
export async function keepAccountToken(serverUrl: string, token: string): Promise<void> {
  if (!canKeepSession()) {
    log('warn', 'session', 'not kept: no secure storage on this computer')
    return
  }
  try {
    const cipher = safeStorage.encryptString(token).toString('base64')
    await write(withAccountToken(current(), serverUrl, cipher))
  } catch (e) {
    log('error', 'session', `not kept: ${describeError(e)}`)
  }
}

/** Forgets the account token kept for that server, if any. Never fails. */
export async function dropAccountToken(serverUrl: string | null): Promise<void> {
  if (serverUrl === null || accountTokenOf(current(), serverUrl) === undefined) return
  try {
    await write(withAccountToken(current(), serverUrl, null))
    log('info', 'session', 'kept session dropped')
  } catch (e) {
    log('error', 'session', `kept session not dropped: ${describeError(e)}`)
  }
}
