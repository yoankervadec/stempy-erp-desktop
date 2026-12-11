import { resolveServerInput } from './serverAddress'

/**
 * machine.json: what this computer keeps for itself, because the server cannot
 * hold it (ROADMAP item 3). Everything else about a computer (its printers, its
 * cash drawer) is a workstation on the server.
 *
 * - serverUrl: the server this installation talks to (needed before any server).
 * - installId: this installation, a random UUID made once. Pairing a workstation
 *   names it, so the server knows which row is this computer.
 *
 * Keys this version does not know (written by a newer app) are kept as they are,
 * so going back to an older version and forward again loses nothing.
 */

export const MACHINE_FILE = 'machine.json'
/** The file before machine.json: { "url": "..." }. Read once, then removed. */
export const LEGACY_SERVER_FILE = 'server.json'

export const MACHINE_VERSION = 1

export interface Machine {
  version: number
  installId: string
  /** Null until one is chosen (the connect screen). */
  serverUrl: string | null
  /** Keys of a newer version, kept as they are. */
  [other: string]: unknown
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
    const machine: Machine = { ...stored, version, installId, serverUrl }
    const changed =
      installId !== stored.installId ||
      serverUrl !== (stored.serverUrl ?? null) ||
      version !== stored.version
    return { machine, changed, corrupt: false, migrated: false }
  }
  const legacy = asObject(legacyServerJson)
  return {
    machine: { version: MACHINE_VERSION, installId: newId(), serverUrl: checkedUrl(legacy?.url) },
    changed: true,
    corrupt,
    migrated: legacyServerJson !== null
  }
}

/** The file's text. */
export function serializeMachine(machine: Machine): string {
  return `${JSON.stringify(machine, null, 2)}\n`
}
