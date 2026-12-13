/**
 * session.json, beside machine.json: the tokens kept for "Stay signed in"
 * (ROADMAP item 4), one entry per server, each token as safeStorage ciphertext
 * in base64 (keptSession.ts). Never a token itself: without safeStorage nothing
 * is written.
 *
 * { "version": 1, "servers": { "<serverUrl>": {
 *     "account": "<ciphertext>",
 *     "pos": { "token": "<ciphertext>", "companyId": 2 } } } }
 *
 * `pos` is the POS session opened under that account session (API_GUIDE 13i), so a
 * till restart keeps its cashier: it is never kept without the account token, and
 * goes with it. Keys this version does not know are kept as they are, in an entry
 * and at the top.
 */

export const SESSION_FILE = 'session.json'
export const SESSION_VERSION = 1

export interface KeptEntry {
  /** The account's token ("Stay signed in"). */
  account?: string
  /** The POS session's token and its company (whose device key it is sent with). */
  pos?: KeptPos
  [other: string]: unknown
}

export interface KeptPos {
  token: string
  companyId: number
}

export interface SessionFile {
  version: number
  servers: Record<string, KeptEntry>
  [other: string]: unknown
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

/** The file's contents (null: no file); anything unreadable is left out. */
export function readSessionFile(json: string | null): SessionFile {
  let stored: unknown
  try {
    stored = json === null ? null : JSON.parse(json)
  } catch {
    stored = null
  }
  if (!isObject(stored)) return { version: SESSION_VERSION, servers: {} }
  const servers: Record<string, KeptEntry> = {}
  for (const [server, entry] of Object.entries(isObject(stored.servers) ? stored.servers : {})) {
    if (!isObject(entry)) continue
    const { account, pos, ...rest } = entry
    // A POS token without its account session is of no use.
    if (typeof account !== 'string' || !BASE64.test(account)) {
      servers[server] = rest
      continue
    }
    servers[server] = isKeptPos(pos) ? { ...rest, account, pos } : { ...rest, account }
  }
  const version =
    typeof stored.version === 'number' && stored.version > SESSION_VERSION
      ? stored.version
      : SESSION_VERSION
  return { ...stored, version, servers }
}

function isKeptPos(v: unknown): v is KeptPos {
  return (
    isObject(v) &&
    typeof v.token === 'string' &&
    BASE64.test(v.token) &&
    typeof v.companyId === 'number' &&
    Number.isInteger(v.companyId) &&
    Object.keys(v).length === 2
  )
}

/** The kept account token (ciphertext) for that server, if any. */
export function accountTokenOf(file: SessionFile, serverUrl: string | null): string | undefined {
  if (serverUrl === null || !Object.hasOwn(file.servers, serverUrl)) return undefined
  return file.servers[serverUrl].account
}

/** The kept POS token (ciphertext) and its company for that server, if any. */
export function posTokenOf(file: SessionFile, serverUrl: string | null): KeptPos | undefined {
  if (serverUrl === null || !Object.hasOwn(file.servers, serverUrl)) return undefined
  return file.servers[serverUrl].pos
}

/**
 * The file with that server's account token set (a string) or dropped (null). Either
 * way the POS token goes: it belonged to the account session before.
 */
export function withAccountToken(
  file: SessionFile,
  serverUrl: string,
  cipher: string | null
): SessionFile {
  const entry: KeptEntry = { ...(file.servers[serverUrl] ?? {}) }
  delete entry.pos
  if (cipher === null) delete entry.account
  else entry.account = cipher
  return withEntry(file, serverUrl, entry)
}

/**
 * The file with that server's POS token set or dropped (null). Set only beside an
 * account token: without one the file is returned unchanged.
 */
export function withPosToken(
  file: SessionFile,
  serverUrl: string,
  pos: KeptPos | null
): SessionFile {
  const entry: KeptEntry = { ...(file.servers[serverUrl] ?? {}) }
  if (pos === null) delete entry.pos
  else if (entry.account === undefined) return file
  else entry.pos = { token: pos.token, companyId: pos.companyId }
  return withEntry(file, serverUrl, entry)
}

function withEntry(file: SessionFile, serverUrl: string, entry: KeptEntry): SessionFile {
  const servers = { ...file.servers }
  if (Object.keys(entry).length > 0) servers[serverUrl] = entry
  else delete servers[serverUrl]
  return { ...file, servers }
}

/** The file's text. */
export function serializeSessionFile(file: SessionFile): string {
  return `${JSON.stringify(file, null, 2)}\n`
}
