import { resolveServerInput } from './serverAddress'

/**
 * machine.json: what this computer keeps for itself, because the server cannot
 * hold it (ROADMAP item 3). Everything else about a computer (its printers, its
 * cash drawer) is a workstation on the server.
 *
 * - serverUrl: the server this installation talks to (needed before any server).
 * - installId: this installation, a random UUID made once. Pairing a workstation
 *   names it, so the server knows which row is this computer.
 * - deviceKeys (version 2): the key each pairing answered, by server address and
 *   company id, as safeStorage ciphertext in base64 (deviceKeys.ts). Never the key
 *   itself: without safeStorage nothing is paired.
 *
 * Keys this version does not know (written by a newer app) are kept as they are,
 * so going back to an older version and forward again loses nothing.
 */

export const MACHINE_FILE = 'machine.json'
/** The file before machine.json: { "url": "..." }. Read once, then removed. */
export const LEGACY_SERVER_FILE = 'server.json'

export const MACHINE_VERSION = 2

export interface Machine {
  version: number
  installId: string
  /** Null until one is chosen (the connect screen). */
  serverUrl: string | null
  deviceKeys: DeviceKeys
  /** Keys of a newer version, kept as they are. */
  [other: string]: unknown
}

/** { [serverUrl]: { [companyId]: "<safeStorage ciphertext, base64>" } } */
export type DeviceKeys = Record<string, Record<string, string>>

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/** The stored keys, without what a hand edit made unreadable (it would only fail later). */
function checkedDeviceKeys(v: unknown): DeviceKeys {
  const keys: DeviceKeys = {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) return keys
  for (const [server, byCompany] of Object.entries(v as Record<string, unknown>)) {
    if (checkedUrl(server) !== server) continue
    if (!byCompany || typeof byCompany !== 'object' || Array.isArray(byCompany)) continue
    const kept: Record<string, string> = {}
    for (const [company, cipher] of Object.entries(byCompany as Record<string, unknown>)) {
      if (/^[1-9][0-9]{0,17}$/.test(company) && typeof cipher === 'string' && BASE64.test(cipher)) {
        kept[company] = cipher
      }
    }
    if (Object.keys(kept).length > 0) keys[server] = kept
  }
  return keys
}

/** The stored key (ciphertext) for that server and company, if any. */
export function deviceKeyOf(
  keys: DeviceKeys,
  serverUrl: string | null,
  companyId: number | null
): string | undefined {
  if (serverUrl === null || companyId === null) return undefined
  return Object.hasOwn(keys, serverUrl) && Object.hasOwn(keys[serverUrl], String(companyId))
    ? keys[serverUrl][String(companyId)]
    : undefined
}

/** The keys with that one set (a string) or removed (null). */
export function withDeviceKey(
  keys: DeviceKeys,
  serverUrl: string,
  companyId: number,
  cipher: string | null
): DeviceKeys {
  const byCompany = { ...(keys[serverUrl] ?? {}) }
  if (cipher === null) delete byCompany[String(companyId)]
  else byCompany[String(companyId)] = cipher
  const next = { ...keys }
  if (Object.keys(byCompany).length > 0) next[serverUrl] = byCompany
  else delete next[serverUrl]
  return next
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function asObject(json: string | null): Record<string, unknown> | null {
  if (json === null) return null
  try {
    const v = JSON.parse(json) as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** A stored address, checked again as if typed: a hand-edited file cannot point anywhere. */
function checkedUrl(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const resolved = resolveServerInput(v)
  return 'url' in resolved ? resolved.url : null
}

export interface ReadResult {
  machine: Machine
  /** It differs from what is on disk: write it. */
  changed: boolean
  /** machine.json was there but unreadable (kept aside before it is written over). */
  corrupt: boolean
  /** The address came from server.json: remove that file once machine.json is written. */
  migrated: boolean
}

/**
 * The machine from the files' contents (null: no such file). A missing or invalid
 * installId gets a new one; an invalid address is dropped (the connect screen asks).
 */
export function readMachine(
  machineJson: string | null,
  legacyServerJson: string | null,
  newId: () => string
): ReadResult {
  const stored = asObject(machineJson)
  const corrupt = machineJson !== null && stored === null
  if (stored) {
    const installId =
      typeof stored.installId === 'string' && UUID.test(stored.installId)
        ? stored.installId.toLowerCase()
        : newId()
    const serverUrl = checkedUrl(stored.serverUrl)
    const version =
      typeof stored.version === 'number' && stored.version > MACHINE_VERSION
        ? stored.version
        : MACHINE_VERSION
    const deviceKeys = checkedDeviceKeys(stored.deviceKeys)
    const machine: Machine = { ...stored, version, installId, serverUrl, deviceKeys }
    const changed =
      installId !== stored.installId ||
      serverUrl !== (stored.serverUrl ?? null) ||
      version !== stored.version ||
      JSON.stringify(deviceKeys) !== JSON.stringify(stored.deviceKeys)
    return { machine, changed, corrupt: false, migrated: false }
  }
  const legacy = asObject(legacyServerJson)
  return {
    machine: {
      version: MACHINE_VERSION,
      installId: newId(),
      serverUrl: checkedUrl(legacy?.url),
      deviceKeys: {}
    },
    changed: true,
    corrupt,
    migrated: legacyServerJson !== null
  }
}

/** The file's text. */
export function serializeMachine(machine: Machine): string {
  return `${JSON.stringify(machine, null, 2)}\n`
}
