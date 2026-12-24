import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import { randomBytes } from 'crypto'
import { readFileSync } from 'fs'
import { join } from 'path'
import { call, findOne, signIn, upsert, type Json } from './api'
import { clipboardText, e2eUser, needsServer, ownProfile, ROOT, serverUrl } from './app'

/**
 * POS sign-in (API_GUIDE 13i): on a
 * paired store workstation, signed in as a store account, an employee's staff ID and PIN open a POS session; the
 * band shows the cashier; "Switch cashier" asks again; a wrong PIN shows the
 * server's message; with "Stay signed in" a relaunch keeps the cashier and opens
 * on the POS; a POS
 * session the server ends (the employee disabled) brings the prompt back while the
 * account stays signed in.
 *
 * Writes to the server: runs only with STEMPY_E2E_WRITE=1. As STEMPY_E2E_USER (who
 * must hold every permission) it sets up, and reuses on later runs, at the
 * company's first store: the POS role E2E_CASHIER (pos.sale.make), the employee
 * E2E-C1 with a PIN, the user E2E_STORE (a new password each run) and its store
 * account, and the workstation E2E-POS. It pairs the computer running the tests to
 * E2E-POS as STEMPY_E2E_USER, and leaves it unpaired, the PIN cleared and no
 * session kept. One wrong PIN per run: five in 15 minutes lock the staff ID
 * (429 LOGIN_RATE_LIMITED).
 */
needsServer()
test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')
test.describe.configure({ mode: 'serial' })

const ROLE = 'E2E_CASHIER'
const EMPLOYEE = 'E2E-C1'
const EMPLOYEE_NAME = 'E2E cashier'
const PIN = '482913'
const STORE_USER = 'E2E_STORE'
const STORE_USER_NAME = 'E2E store'
const WORKSTATION = 'E2E-POS'
/** Not this computer's own: pairing it would unpair the workstation it really is. */
const profile = ownProfile()
const storePassword = `E2e-${randomBytes(9).toString('base64url')}`

let admin: string
let store: Json
let employeeId: number
let workstationId: number
let app: ElectronApplication | undefined
let page: Page

async function setEmployeeEnabled(isEnabled: boolean): Promise<void> {
  const row = await call(admin, 'GET', `/staff/employees/${employeeId}`)
  if (row.isEnabled !== isEnabled) {
    await call(admin, 'PATCH', `/staff/employees/${employeeId}`, {
      version: row.version,
      isEnabled
    })
  }
}

async function unpairIfPaired(): Promise<void> {
  const row = await call(admin, 'GET', `/devices/workstations/${workstationId}`)
  if (row.paired) await call(admin, 'POST', `/devices/workstations/${workstationId}/unpair`)
}

async function start(): Promise<void> {
  app = await electron.launch({ args: [ROOT, profile.arg], cwd: ROOT })
  page = await app.firstWindow()
  page.setDefaultTimeout(10_000)
  // The sign-in form, or a restored session's first page.
  await page.locator('input[type=password], h1').first().waitFor()
}

async function stop(): Promise<void> {
  await app?.close()
  app = undefined
}

async function signedInAs(): Promise<string | null> {
  return page.evaluate(async () => (await window.stempy.session.get())?.user.userNo ?? null)
}

/** Signs out through the bridge (whoever it is) and shows the sign-in form. */
async function signOut(): Promise<void> {
  await page.evaluate(() => window.stempy.session.logout())
  await page.reload()
  await page.locator('input[type=password]').waitFor()
}

async function signInForm(userNo: string, password: string, stay: boolean): Promise<void> {
  await page.locator('input').first().fill(userNo)
  await page.locator('input[type=password]').fill(password)
  if (stay) await page.getByRole('checkbox', { name: 'Stay signed in' }).check()
  await page.keyboard.press('Enter')
  await page.locator('h1').first().waitFor()
}

const prompt = (): ReturnType<Page['locator']> => page.locator('[data-pos-prompt]')
const bar = (label: string): ReturnType<Page['locator']> =>
  page.getByRole('textbox', { name: label, exact: true })
const band = (): ReturnType<Page['locator']> => page.locator('[data-pos-band]')

async function signInToPos(employeeNo: string, pin: string): Promise<void> {
  // The input bar has the focus: typed as a cashier would.
  await bar('Staff ID').fill(employeeNo)
  await bar('Staff ID').press('Enter')
  await bar('PIN').fill(pin)
  await bar('PIN').press('Enter')
}

/** The entry session.json holds for this server. */
async function keptEntry(): Promise<Json> {
  const userData = await app!.evaluate(({ app: a }) => a.getPath('userData'))
  const file = JSON.parse(readFileSync(join(userData, 'session.json'), 'utf8')) as Json
  return ((file.servers as Record<string, Json> | undefined)?.[serverUrl()] ?? {}) as Json
}

test.beforeAll(async () => {
  admin = await signIn(e2eUser().userNo, e2eUser().password)
  const sale = ((await call(admin, 'GET', '/staff/pos-permissions')).data as Json[]).find(
    (p) => p.name === 'pos.sale.make'
  )
  if (!sale) throw new Error('the server does not declare pos.sale.make')
  const found = await findOne(admin, '/inventory/sites', 'kind', 'STORE')
  if (!found) throw new Error('the company has no store (scripts/seed-dev-data.py makes one)')
  store = found

  const role = await upsert(admin, '/staff/pos-roles', 'code', {
    code: ROLE,
    name: 'E2E cashier role',
    allPermissions: false,
    isEnabled: true,
    permissions: ['pos.sale.make']
  })
  const employee = await upsert(admin, '/staff/employees', 'employeeNo', {
    employeeNo: EMPLOYEE,
    name: EMPLOYEE_NAME,
    homeSiteId: store.id,
    posRoleId: role.id,
    isEnabled: true
  })
  employeeId = employee.id as number
  await call(admin, 'POST', `/staff/employees/${employeeId}/pin`, { pin: PIN })

  const user =
    (await findOne(admin, '/access/users', 'userNo', STORE_USER)) ??
    (await call(admin, 'POST', '/access/users', { userNo: STORE_USER, name: STORE_USER_NAME }))
  await call(admin, 'POST', `/access/users/${String(user.id)}/password`, {
    password: storePassword
  })
  await call(admin, 'PUT', `/access/members/${String(user.id)}`, { isEnabled: true, roles: [] })
  await upsert(admin, '/devices/store-accounts', 'userId', {
    userId: user.id,
    siteId: store.id,
    isEnabled: true
  })
  const workstation = await upsert(admin, '/devices/workstations', 'code', {
    code: WORKSTATION,
    description: 'E2E POS',
    siteId: store.id,
    isEnabled: true
  })
  workstationId = workstation.id as number
  await unpairIfPaired()

  // Paired as STEMPY_E2E_USER (a store account may not pair), then signed out.
  await start()
  if (await page.locator('input[type=password]').count()) {
    await signInForm(e2eUser().userNo, e2eUser().password, false)
  } else if ((await signedInAs()) !== e2eUser().userNo) {
    await signOut()
    await signInForm(e2eUser().userNo, e2eUser().password, false)
  }
  const row = await call(admin, 'GET', `/devices/workstations/${workstationId}`)
  const paired = await page.evaluate(
    ([path, version]) => window.stempy.workstation.pair(path, version),
    [`/devices/workstations/${workstationId}/pair`, row.version as number] as const
  )
  if (paired.failure) throw new Error(`cannot pair here: ${paired.failure}`)
  expect(paired.response.status).toBe(200)
  await signOut()
  await signInForm(STORE_USER, storePassword, true)
})

test.afterAll(async () => {
  if (app) {
    // No session kept for the next specs.
    if (await signedInAs().catch(() => null)) {
      await page.evaluate(() => window.stempy.session.logout())
    }
    await stop()
  }
  profile.remove()
  if (!admin) return
  if (employeeId) {
    await setEmployeeEnabled(true)
    const row = await call(admin, 'GET', `/staff/employees/${employeeId}`)
    if (row.pinSetAt) await call(admin, 'POST', `/staff/employees/${employeeId}/clear-pin`, {})
  }
  if (workstationId) await unpairIfPaired()
})

test("a wrong PIN shows the server's message, and the PIN is cleared", async () => {
  // A store account on its till: straight to the POS, not the home page.
  await expect(page.getByRole('heading', { name: 'Point of sale' })).toBeVisible()
  await signInToPos(EMPLOYEE, '000000')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(bar('PIN')).toHaveValue('')
  await expect(bar('PIN')).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Staff ID' }).click()
  // The account is still signed in.
  expect(await signedInAs()).toBe(STORE_USER)
})

test('leaving the POS: the menu offers it again', async () => {
  await page.getByRole('button', { name: 'Exit' }).click()
  await page.getByRole('button', { name: STORE_USER_NAME, exact: true }).click()
  await page.getByRole('menuitem', { name: 'Point of sale' }).click()
  await expect(bar('Staff ID')).toBeVisible()
})

test('staff ID and PIN open a POS session: the band shows the cashier', async () => {
  await signInToPos(EMPLOYEE, PIN)
  await expect(band()).toContainText(`${EMPLOYEE_NAME} (${EMPLOYEE})`)
  await expect(band()).toContainText('E2E cashier role')
  await expect(band()).toContainText(String(store.code))
  await expect(band()).toContainText(WORKSTATION)
  await expect(prompt()).toHaveCount(0)

  // Kept beside the account token, as ciphertext only.
  const pos = (await keptEntry()).pos as Json
  expect(pos.companyId).toEqual(expect.any(Number))
  expect(pos.token).toMatch(/^[A-Za-z0-9+/]+={0,2}$/)
  expect(pos.token).not.toMatch(/^[A-Za-z0-9_-]{43}$/)

  // Diagnostics name the cashier, never the PIN.
  await page.evaluate(() => window.stempy.diagnostics.copy())
  const text = await clipboardText(app!)
  expect(text).toMatch(new RegExp(`\\nPOS: +${EMPLOYEE} \\(id ${employeeId}\\)`))
  expect(text).not.toContain(PIN)
})

test('with "Stay signed in", a relaunch keeps the cashier and opens on the POS', async () => {
  await stop()
  await start()
  expect(await signedInAs()).toBe(STORE_USER)
  await expect(page.getByRole('heading', { name: 'Point of sale' })).toBeVisible()
  await expect(band()).toContainText(`${EMPLOYEE_NAME} (${EMPLOYEE})`)
})

test('"Switch cashier" ends the POS session and asks again', async () => {
  await page.getByRole('banner').getByRole('button', { name: 'Switch cashier' }).click()
  await expect(bar('Staff ID')).toBeVisible()
  expect(await page.evaluate(() => window.stempy.pos.get())).toBeNull()
  expect((await keptEntry()).pos).toBeUndefined()
  expect((await keptEntry()).account).toBeDefined()
  // The first PIN made the account's session the till's: no idle end.
  const account = await page.evaluate(() =>
    window.stempy.api.request({ method: 'GET', path: '/auth/session' })
  )
  expect(account.body).toMatchObject({ idleTimeoutSeconds: null })
  // A POS call now has no token to go with.
  const answer = await page.evaluate(() =>
    window.stempy.api.request({ method: 'GET', path: '/pos/session', pos: true })
  )
  expect(answer.status).toBe(401)
})

test('the employee disabled: the next POS call returns to the prompt, the account stays', async () => {
  await signInToPos(EMPLOYEE, PIN)
  await expect(band()).toContainText(EMPLOYEE_NAME)
  await setEmployeeEnabled(false)
  // The next call made with the POS token (the sale screens will make them).
  const answer = await page.evaluate(() =>
    window.stempy.api.request({ method: 'GET', path: '/pos/session', pos: true })
  )
  expect(answer.status).toBe(401)
  await expect(page.getByText('The POS session has ended', { exact: false })).toBeVisible()
  await expect(band()).not.toContainText(EMPLOYEE_NAME)
  // The account session is untouched: signed in, and its calls still work.
  expect(await signedInAs()).toBe(STORE_USER)
  const me = await page.evaluate(() =>
    window.stempy.api.request({ method: 'GET', path: '/auth/me' })
  )
  expect(me.status).toBe(200)
  expect((await keptEntry()).pos).toBeUndefined()
  expect((await keptEntry()).account).toBeDefined()
})
