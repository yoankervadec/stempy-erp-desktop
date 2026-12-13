/**
 * session.json, beside machine.json: the tokens kept for "Stay signed in"
 * (ROADMAP item 4), one entry per server, each token as safeStorage ciphertext
 * in base64 (keptSession.ts). Never a token itself: without safeStorage nothing
 * is written.
 *
 * { "version": 1, "servers": { "<serverUrl>": { "account": "<ciphertext>" } } }
 *
 * An entry may hold more than the account token (the POS token, session 5): keys
 * this version does not know are kept as they are, in an entry and at the top.
 */

export const SESSION_FILE = 'session.json'
export const SESSION_VERSION = 1

export interface KeptEntry {
  /** The account's token ("Stay signed in"). */
  account?: string
  [other: string]: unknown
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
    const { account, ...rest } = entry
    servers[server] =
      typeof account === 'string' && BASE64.test(account) ? { ...rest, account } : rest
  }
  const version =
    typeof stored.version === 'number' && stored.version > SESSION_VERSION
      ? stored.version
      : SESSION_VERSION
  return { ...stored, version, servers }
}

/** The kept account token (ciphertext) for that server, if any. */
export function accountTokenOf(file: SessionFile, serverUrl: string | null): string | undefined {
  if (serverUrl === null || !Object.hasOwn(file.servers, serverUrl)) return undefined
  return file.servers[serverUrl].account
}

/** The file with that server's account token set (a string) or dropped (null). */
export function withAccountToken(
  file: SessionFile,
  serverUrl: string,
  cipher: string | null
): SessionFile {
  const entry: KeptEntry = { ...(file.servers[serverUrl] ?? {}) }
  if (cipher === null) delete entry.account
  else entry.account = cipher
  const servers = { ...file.servers }
  if (Object.keys(entry).length > 0) servers[serverUrl] = entry
  else delete servers[serverUrl]
  return { ...file, servers }
}

/** The file's text. */
export function serializeSessionFile(file: SessionFile): string {
  return `${JSON.stringify(file, null, 2)}\n`
}
