import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'fs'
import { hostname } from 'os'
import { join } from 'path'
import { call, findOne, signIn, type Json } from './api'
import { clipboardText, e2eUser, launch, MOD, needsServer, openLink, serverUrl } from './app'

/**
 * Pairing this computer to a workstation (API_GUIDE 13h, ROADMAP item 3): the
 * pair action runs in the main process, which keeps the device key in
 * machine.json as safeStorage ciphertext only and sends it as X-Device-Key; "This computer" opens the row it is paired
 * to; once unpaired, GET .../current finds nothing and the key is dropped.
 *
 * Writes to the server: runs only with STEMPY_E2E_WRITE=1. As STEMPY_E2E_USER
 * (who must hold devices.workstation.*) it sets up, and reuses on later runs, the
 * workstation E2E-PAIR, and leaves it unpaired. It pairs the computer running the
 * tests, in the app's own data folder: a key left by a failed run is dropped at the
 * next sign-in, when the server no longer knows it.
 */
needsServer()
test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')
test.describe.configure({ mode: 'serial' })

const CODE = 'E2E-PAIR'
const PATH = '/devices/workstations'

let admin: string
let workstationId: number
let companyId: number
let app: ElectronApplication | undefined
let page: Page

async function unpairIfPaired(): Promise<void> {
  const row = await call(admin, 'GET', `${PATH}/${workstationId}`)
  if (row.paired) await call(admin, 'POST', `${PATH}/${workstationId}/unpair`)
}

/** The device keys machine.json holds for this server: { companyId: ciphertext }. */
async function storedKeys(): Promise<Record<string, string>> {
  const userData = await app!.evaluate(({ app: a }) => a.getPath('userData'))
  const machine = JSON.parse(readFileSync(join(userData, 'machine.json'), 'utf8')) as Json
  expect(machine.version).toBeGreaterThanOrEqual(2)
  const keys = (machine.deviceKeys ?? {}) as Record<string, Record<string, string>>
  return keys[serverUrl()] ?? {}
}

test.beforeAll(async () => {
  admin = await signIn(e2eUser().userNo, e2eUser().password)
  const found = await findOne(admin, PATH, 'code', CODE)
  const row: Json =
    found ?? (await call(admin, 'POST', PATH, { code: CODE, description: 'E2E pairing' }))
  workstationId = row.id as number
  await unpairIfPaired()
  ;({ app, page } = await launch())
  companyId = await page.evaluate(async () => (await window.stempy.session.get())!.companyId!)
})

test.afterAll(async () => {
  await app?.close()
  if (admin && workstationId) await unpairIfPaired()
})

const card = (p: Page): Locator => p.locator('section.mantine-Modal-content').first()
const dialog = (p: Page): Locator => p.locator('section.mantine-Modal-content').last()

async function openThisComputer(): Promise<void> {
  const name = await page.evaluate(async () => (await window.stempy.session.get())!.user.name)
  await page.getByRole('button', { name, exact: true }).click()
  await page.getByRole('menuitem', { name: 'This computer' }).click()
}

test('pairs this computer: the row says so, and only ciphertext is stored', async () => {
  await openLink(app!, page, `/r/workstation/${workstationId}`)
  await expect(card(page).getByText(`Workstation ${CODE}`)).toBeVisible()
  await card(page).getByRole('button', { name: 'Pair this computer' }).click()
  // The server's question first, then the client's own call.
  await expect(dialog(page).locator('.mantine-Alert-root')).toBeVisible()
  await dialog(page).getByRole('button', { name: 'Pair this computer' }).click()
  await expect(card(page).locator('[data-field="pairedHost"] input')).toHaveValue(hostname())

  const row = await call(admin, 'GET', `${PATH}/${workstationId}`)
  expect(row).toMatchObject({ paired: true, pairedHost: hostname() })
  expect(row.pairedPlatform).toBe(process.platform === 'win32' ? 'win' : 'mac')

  const cipher = (await storedKeys())[String(companyId)]
  expect(cipher).toMatch(/^[A-Za-z0-9+/]+={0,2}$/)
  // A key is 43 base64url characters; safeStorage's ciphertext is longer and not it.
  expect(cipher).not.toMatch(/^[A-Za-z0-9_-]{43}$/)
  await page.keyboard.press('Escape')
})

test('"This computer" opens the paired workstation, and diagnostics name it', async () => {
  await openThisComputer()
  await expect(card(page).getByText(`Workstation ${CODE}`)).toBeVisible()
  await page.keyboard.press('Escape')

  await page.keyboard.press(`${MOD}+k`)
  await page.keyboard.insertText('Copy diagnostics')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Diagnostics copied', { exact: false })).toBeVisible()
  const text = await clipboardText(app!)
  expect(text).toMatch(new RegExp(`\\nPaired: +yes, workstation ${CODE} \\(id ${workstationId}\\)`))
  expect(text).not.toContain((await storedKeys())[String(companyId)])
})

test('unpaired here, the key is dropped at once and "This computer" finds nothing', async () => {
  await openLink(app!, page, `/r/workstation/${workstationId}`)
  await card(page).getByRole('button', { name: 'Unpair' }).click()
  await dialog(page).getByRole('button', { name: 'Unpair' }).click()
  await expect(card(page).locator('[data-field="pairedHost"] input')).toHaveValue('')
  await page.keyboard.press('Escape')

  // A write on a workstation reads this computer's again: the server no longer
  // knows the key (404 DEVICE_NOT_PAIRED), so it is dropped without waiting for a
  // sign-in, and the POS entry and "This computer" follow.
  await expect.poll(async () => (await storedKeys())[String(companyId)]).toBeUndefined()
  expect(await page.evaluate(() => window.stempy.workstation.current())).toBeNull()
  await openThisComputer()
  await expect(page.getByText('not paired to a workstation', { exact: false })).toBeVisible()
})
