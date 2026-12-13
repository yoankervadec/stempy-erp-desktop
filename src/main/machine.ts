import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import { describeError, log } from './log'
import {
  LEGACY_SERVER_FILE,
  MACHINE_FILE,
  readMachine,
  serializeMachine,
  type DeviceKeys,
  type Machine
} from './machineFile'

/**
 * This computer's own file (machineFile.ts), in the app's data folder. Read and
 * written by the main process only; the renderer sees what it needs through the
 * bridge (the server address), never the file.
 */

let machine: Machine | null = null

function dir(): string {
  return app.getPath('userData')
}

function readText(path: string): string | null {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

/** Reads machine.json (moving server.json into it once). Called at startup, before any window. */
export function loadMachine(): void {
  const path = join(dir(), MACHINE_FILE)
  const legacyPath = join(dir(), LEGACY_SERVER_FILE)
  const result = readMachine(readText(path), readText(legacyPath), randomUUID)
  machine = result.machine
  if (!result.changed) return
  try {
    mkdirSync(dir(), { recursive: true })
    if (result.corrupt) {
      // Kept for a look, not read again.
      renameSync(path, `${path}.corrupt`)
      log('warn', 'machine', `${MACHINE_FILE} could not be read: kept as ${MACHINE_FILE}.corrupt`)
    }
    writeFileSync(`${path}.tmp`, serializeMachine(machine), 'utf8')
    renameSync(`${path}.tmp`, path)
    if (result.migrated) {
      rmSync(legacyPath, { force: true })
      log('info', 'machine', `${LEGACY_SERVER_FILE} moved into ${MACHINE_FILE}`)
    }
  } catch (e) {
    // Runs from memory this time; written again on the next change or launch.
    log('error', 'machine', `${MACHINE_FILE} not written: ${describeError(e)}`)
  }
}

function current(): Machine {
  if (!machine) throw new Error('loadMachine() was not called')
  return machine
}

/** This installation's id: a UUID, the same on every launch. */
export function installId(): string {
  return current().installId
}

/** The chosen server's address, as stored; null before one is chosen. */
export function storedServerUrl(): string | null {
  return current().serverUrl
}

/** The paired workstations' keys, as stored (ciphertext): deviceKeys.ts reads them. */
export function storedDeviceKeys(): DeviceKeys {
  return current().deviceKeys
}

/** Changes the file (written aside, then renamed: a crash never leaves half a file). */
export async function updateMachine(
  change: Partial<Omit<Machine, 'version' | 'installId'>>
): Promise<void> {
  const next = { ...current(), ...change }
  const path = join(dir(), MACHINE_FILE)
  await mkdir(dir(), { recursive: true })
  await writeFile(`${path}.tmp`, serializeMachine(next), 'utf8')
  await rename(`${path}.tmp`, path)
  machine = next
}
