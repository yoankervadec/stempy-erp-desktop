import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { call, findOne, signIn, type Json } from './api'
import { e2eUser, launch, needsServer, openLink } from './app'

/**
 * Staff and devices through the generic screens (CLIENT_UPDATES 2026-12-12):
 * a POS role's permissions tab lists the POS catalogue (GET /staff/pos-permissions),
 * not the back-office one; an employee's PIN is set and cleared with the generic
 * action dialog (masked, never kept, clearPin asks first); a workstation does
 * not offer `pair`, which the client does not run yet.
 *
 * Writes to the server: runs only with STEMPY_E2E_WRITE=1. As STEMPY_E2E_USER
 * (who must hold every permission) it sets up, and reuses on later runs: the
 * POS role E2E_POS, the employee E2E01 at the company's first store (the
 * dev seed makes one), and the workstation E2E-WS. The employee's PIN is
 * cleared at the end. The server must declare at least one POS permission.
 */
needsServer()
test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')

const ROLE = 'E2E_POS'
const EMPLOYEE = 'E2E01'
const WORKSTATION = 'E2E-WS'

/** Creates the row, or brings the existing one (found by `key`) to these values. */
async function upsert(token: string, path: string, key: string, values: Json): Promise<Json> {
  const row = await findOne(token, path, key, values[key])
  if (!row) return call(token, 'POST', path, values)
  const rest = Object.fromEntries(Object.entries(values).filter(([k]) => k !== key))
  return call(token, 'PATCH', `${path}/${String(row.id)}`, { version: row.version, ...rest })
}

let admin: string
let posPermissions: string[]
let roleId: number
let employeeId: number
let workstationId: number
let app: ElectronApplication | undefined
let page: Page

test.beforeAll(async () => {
  admin = await signIn(e2eUser().userNo, e2eUser().password)
  posPermissions = ((await call(admin, 'GET', '/staff/pos-permissions')).data as Json[]).map(
    (p) => p.name as string
  )
  if (posPermissions.length === 0) throw new Error('the server declares no POS permission')
  const store = await findOne(admin, '/inventory/sites', 'kind', 'STORE')
  if (!store) throw new Error('the company has no store (scripts/seed-dev-data.py makes one)')
  const role = await upsert(admin, '/staff/pos-roles', 'code', {
    code: ROLE,
    name: 'E2E cashier',
    allPermissions: false,
    isEnabled: true,
    permissions: [posPermissions[0]]
  })
  roleId = role.id as number
  const employee = await upsert(admin, '/staff/employees', 'employeeNo', {
    employeeNo: EMPLOYEE,
    name: 'E2E employee',
    homeSiteId: store.id,
    posRoleId: roleId,
    isEnabled: true
  })
  employeeId = employee.id as number
  if (employee.pinSetAt) {
    await call(admin, 'POST', `/staff/employees/${employeeId}/clear-pin`, {})
  }
  const workstation = await upsert(admin, '/devices/workstations', 'code', {
    code: WORKSTATION,
    description: 'E2E workstation',
    isEnabled: true
  })
  workstationId = workstation.id as number
  ;({ app, page } = await launch())
})

test.afterAll(async () => {
  await app?.close()
  if (!admin || !employeeId) return
  const employee = await call(admin, 'GET', `/staff/employees/${employeeId}`)
  if (employee.pinSetAt) await call(admin, 'POST', `/staff/employees/${employeeId}/clear-pin`, {})
})

const modal = (p: Page): Locator => p.locator('section.mantine-Modal-content').last()
const record = (p: Page): Locator => p.locator('section.mantine-Modal-content').first()

test("a POS role's permissions tab lists the POS catalogue", async () => {
  await openLink(app!, page, `/r/posRole/${roleId}`)
  await expect(record(page).getByText(`POS role ${ROLE}`)).toBeVisible()
  await record(page).getByRole('tab', { name: 'Permissions' }).click()
  for (const name of posPermissions) {
    await expect(record(page).getByRole('checkbox', { name, exact: true })).toBeVisible()
  }
  await expect(record(page).getByRole('checkbox', { name: posPermissions[0] })).toBeChecked()
  // Not the back office's: a user role's permission is not offered here.
  await expect(record(page).getByRole('checkbox', { name: 'sales.invoice.read' })).toHaveCount(0)
  await page.keyboard.press('Escape')
})

test("an employee's PIN is set, not kept, and cleared after a question", async () => {
  await openLink(app!, page, `/r/employee/${employeeId}`)
  const card = record(page)
  const pinSetAt = card.locator('[data-field="pinSetAt"] input')
  await expect(pinSetAt).toHaveValue('')
  // No PIN yet: nothing to clear.
  await expect(card.getByRole('button', { name: 'Clear PIN' })).toHaveCount(0)

  await card.getByRole('button', { name: 'Set PIN' }).click()
  const dialog = modal(page)
  const pin = dialog.getByLabel(/PIN/)
  await expect(pin).toHaveAttribute('type', 'password')
  // A refusal (too short) lands on the input.
  await pin.fill('12')
  await dialog.getByRole('button', { name: 'Set PIN' }).click()
  await expect(pin).toHaveAttribute('aria-invalid', 'true')
  await pin.fill('482913')
  await dialog.getByRole('button', { name: 'Set PIN' }).click()
  await expect(pinSetAt).not.toHaveValue('')
  expect((await call(admin, 'GET', `/staff/employees/${employeeId}`)).pinSetAt).toBeTruthy()

  // Opened again, the dialog starts empty: the PIN was not kept.
  await card.getByRole('button', { name: 'Set PIN' }).click()
  await expect(modal(page).getByLabel(/PIN/)).toHaveValue('')
  await modal(page).getByRole('button', { name: 'Cancel' }).click()

  // Clearing asks first, in the server's words.
  await card.getByRole('button', { name: 'Clear PIN' }).click()
  await expect(modal(page).locator('.mantine-Alert-root')).toBeVisible()
  await modal(page).getByRole('button', { name: 'Clear PIN' }).click()
  await expect(pinSetAt).toHaveValue('')
  expect((await call(admin, 'GET', `/staff/employees/${employeeId}`)).pinSetAt).toBeNull()
  await page.keyboard.press('Escape')
})

test('a workstation does not offer pairing yet; its pairing fields are read only', async () => {
  // Session 3 of docs/plans/2026-12-12-server-updates.md replaces this with pairing.
  await openLink(app!, page, `/r/workstation/${workstationId}`)
  const card = record(page)
  await expect(card.getByText(`Workstation ${WORKSTATION}`)).toBeVisible()
  await expect(card.getByRole('button', { name: 'Pair this computer' })).toHaveCount(0)
  await expect(card.locator('[data-field="pairedHost"] input')).toHaveAttribute('readonly', '')
  await page.keyboard.press('Escape')
})
