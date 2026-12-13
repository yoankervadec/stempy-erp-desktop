import { safeStorage } from 'electron'
import { describeError, log } from './log'
import { storedDeviceKeys, updateMachine } from './machine'
import { deviceKeyOf, withDeviceKey } from './machineFile'
import { serverUrl } from './server'

/**
 * The keys of this computer's workstation pairings (API_GUIDE 13h), one per
 * server and company. Kept in machine.json only as safeStorage ciphertext (the
 * OS keychain's key), read back here, and sent by http.ts as X-Device-Key. They
 * never reach the renderer, the log or the diagnostics. Without safeStorage
 * nothing is kept, and pairing is refused before it is asked.
 */

/** The keys read back this run, by "server|company": a decryption asks the keychain. */
const plain = new Map<string, string | null>()

function slot(server: string, companyId: number): string {
  return `${server}|${companyId}`
}

/** Whether a key can be kept at all (the keychain is there). */
export function canKeepDeviceKeys(): boolean {
  return safeStorage.isEncryptionAvailable()
}

/** The key to send for that company on the chosen server, if this computer is paired there. */
export function deviceKeyFor(companyId: number | null): string | undefined {
  const server = serverUrl()
  if (server === null || companyId === null) return undefined
  const at = slot(server, companyId)
  const known = plain.get(at)
  if (known !== undefined) return known ?? undefined
  const cipher = deviceKeyOf(storedDeviceKeys(), server, companyId)
  let key: string | null = null
  if (cipher !== undefined) {
    try {
      key = safeStorage.decryptString(Buffer.from(cipher, 'base64'))
    } catch (e) {
      // Another user's keychain, or a reinstalled system: the pairing is lost here.
      log(
        'warn',
        'device',
        `company ${companyId}: the stored key cannot be read (${describeError(e)})`
      )
    }
  }
  plain.set(at, key)
  return key ?? undefined
}

/** Keeps the key a pairing answered. Used this run even if it cannot be written. */
export async function keepDeviceKey(companyId: number, key: string): Promise<void> {
  const server = serverUrl()
  if (server === null) return
  plain.set(slot(server, companyId), key)
  try {
    const cipher = safeStorage.encryptString(key).toString('base64')
    await updateMachine({
      deviceKeys: withDeviceKey(storedDeviceKeys(), server, companyId, cipher)
    })
    log('info', 'device', `company ${companyId}: paired, key kept`)
  } catch (e) {
    log('error', 'device', `company ${companyId}: the key could not be kept (${describeError(e)})`)
  }
}

/** Forgets the key (the server no longer knows it). */
export async function dropDeviceKey(companyId: number): Promise<void> {
  const server = serverUrl()
  if (server === null) return
  plain.set(slot(server, companyId), null)
  if (deviceKeyOf(storedDeviceKeys(), server, companyId) === undefined) return
  try {
    await updateMachine({ deviceKeys: withDeviceKey(storedDeviceKeys(), server, companyId, null) })
    log('info', 'device', `company ${companyId}: not paired any more, key dropped`)
  } catch (e) {
    log(
      'error',
      'device',
      `company ${companyId}: the key could not be dropped (${describeError(e)})`
    )
  }
}
