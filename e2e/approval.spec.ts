import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { e2eUser, launch, MOD, needsServer, serverUrl } from './app'

/**
 * Approvals by PIN (API_GUIDE 13e): an invoice discount above the cashier's
 * limit opens the PIN dialog; a wrong PIN and an approver whose own limit is
 * too low stay in it; the supervisor's PIN saves the invoice.
 *
 * Writes to the server: runs only with STEMPY_E2E_WRITE=1. As STEMPY_E2E_USER
 * (who must hold every permission) it sets up, and reuses on later runs:
 * - roles E2E_CASHIER (document discount limit 5 %) and E2E_SUPERVISOR (50 %);
 * - users E2E_CASHIER and E2E_SUPERVISOR in the request's company, with a new
 *   random password each run, English, and the PINs below;
 * - the DISCOUNT reason code E2E_DISC.
 * The draft invoice it makes is deleted, and both users are disabled at the end
 * (users are never deleted), so their PINs approve nothing between runs.
 *
 * The server allows 5 wrong PINs per user number in 15 minutes; each run spends
 * one on E2E_SUPERVISOR, so at most 4 runs in a row.
 */
needsServer()
test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')

const CASHIER = 'E2E_CASHIER'
const SUPERVISOR = 'E2E_SUPERVISOR'
const REASON = 'E2E_DISC'
const PIN = { [CASHIER]: '1357', [SUPERVISOR]: '2468' } as const
const PERMISSIONS = [
  'sales.invoice.read',
  'sales.invoice.create',
  'sales.invoice.update',
  'sales.invoice.delete',
  'sales.salesStaff.read',
  'masterdata.customer.read',
  'masterdata.product.read',
  'masterdata.productCategory.read',
  'masterdata.currency.read',
  'masterdata.unitOfMeasure.read',
  'pricing.price.read',
  'pricing.reasonCode.read'
]

type Json = Record<string, unknown>

/** One request to the server; a refusal fails the setup with the server's answer. */
async function call(
  token: string | null,
  method: string,
  path: string,
  body?: unknown
): Promise<Json> {
  const res = await fetch(`${serverUrl()}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`)
  return text ? (JSON.parse(text) as Json) : {}
}

async function signIn(userNo: string, password: string): Promise<string> {
  return (await call(null, 'POST', '/auth/login', { userNo, password })).token as string
}

/** The first row where `field` equals `value`, or null. */
async function findOne(
  token: string,
  path: string,
  field: string,
  value: unknown
): Promise<Json | null> {
  const page = await call(token, 'QUERY', path, {
    where: { field, op: 'equals', value },
    page: { limit: 1 }
  })
  return (page.data as Json[])[0] ?? null
}

/** Creates the row, or brings the existing one (found by `key`) to these values. */
async function upsert(token: string, path: string, key: string, values: Json): Promise<Json> {
  const row = await findOne(token, path, key, values[key])
  if (!row) return call(token, 'POST', path, values)
  // The key is create-only: left out of the update.
  const rest = Object.fromEntries(Object.entries(values).filter(([k]) => k !== key))
  return call(token, 'PATCH', `${path}/${String(row.id)}`, { version: row.version, ...rest })
}

/** A user of the request's company in that role, enabled, with a new password and its PIN. */
async function ensureUser(
  admin: string,
  userNo: string,
  role: string
): Promise<{ id: number; password: string }> {
  const user = await upsert(admin, '/access/users', 'userNo', {
    userNo,
    name: userNo,
    isEnabled: true
  })
  const password = randomBytes(12).toString('hex')
  await call(admin, 'POST', `/access/users/${user.id}/password`, { password })
  await call(admin, 'PUT', `/access/members/${user.id}`, { isEnabled: true, roles: [role] })
  const token = await signIn(userNo, password)
  await call(token, 'PATCH', '/auth/me', { language: 'en' })
  await call(token, 'PUT', '/auth/me/pin', {
    currentPassword: password,
    pin: PIN[userNo as keyof typeof PIN]
  })
  await call(token, 'POST', '/auth/logout')
  return { id: user.id as number, password }
}

let admin: string
let cashier: { id: number; password: string }
let supervisor: { id: number; password: string }
let invoiceId: number | null = null
let app: ElectronApplication | undefined
let page: Page

test.beforeAll(async () => {
  admin = await signIn(e2eUser().userNo, e2eUser().password)
  for (const [code, limit] of [
    [CASHIER, '5'],
    [SUPERVISOR, '50']
  ] as const) {
    const role = await upsert(admin, '/access/roles', 'code', {
      code,
      name: `E2E ${code === CASHIER ? 'cashier' : 'supervisor'}`,
      isEnabled: true,
      permissions: PERMISSIONS
    })
    await upsert(admin, '/pricing/discount-limits', 'roleId', {
      roleId: role.id,
      maxLineDiscountPercent: limit,
      maxDocumentDiscountPercent: limit
    })
  }
  await upsert(admin, '/pricing/reason-codes', 'code', {
    code: REASON,
    name: 'E2E discount',
    kind: 'DISCOUNT',
    isEnabled: true
  })
  cashier = await ensureUser(admin, CASHIER, CASHIER)
  supervisor = await ensureUser(admin, SUPERVISOR, SUPERVISOR)

  // A draft with one priced line, the cashier's own, in the product's currency.
  const products = await call(admin, 'QUERY', '/masterdata/products', {
    where: {
      and: [
        { field: 'isEnabled', op: 'equals', value: true },
        { field: 'unitAmount', op: 'greaterThan', value: '0' }
      ]
    },
    page: { limit: 1 }
  })
  const product = (products.data as Json[])[0]
  if (!product) throw new Error('the server has no enabled product with a price')
  const customer = await findOne(admin, '/masterdata/customers', 'currencyId', product.currencyId)
  if (!customer)
    throw new Error(`the server has no customer in currency ${String(product.currencyId)}`)
  const token = await signIn(CASHIER, cashier.password)
  const fresh = await call(token, 'GET', '/sales/invoices/new')
  const invoice = await call(token, 'POST', '/sales/invoices', {
    customerId: customer.id,
    invoiceDate: fresh.invoiceDate,
    dueDate: fresh.dueDate ?? fresh.invoiceDate,
    customerReference: `e2e approval ${Date.now()}`,
    lines: [{ productId: product.id, quantity: '1' }]
  })
  invoiceId = invoice.id as number
  await call(token, 'POST', '/auth/logout')

  ;({ app, page } = await launch({ userNo: CASHIER, password: cashier.password }))
})

test.afterAll(async () => {
  await app?.close()
  if (!admin) return
  if (invoiceId !== null) {
    const invoice = await call(admin, 'GET', `/sales/invoices/${invoiceId}`)
    await call(admin, 'DELETE', `/sales/invoices/${invoiceId}?version=${String(invoice.version)}`)
  }
  for (const userNo of [CASHIER, SUPERVISOR]) {
    const user = await findOne(admin, '/access/users', 'userNo', userNo)
    if (user?.isEnabled) {
      await call(admin, 'PATCH', `/access/users/${user.id}`, {
        version: user.version,
        isEnabled: false
      })
    }
  }
})

const modal = (p: Page): ReturnType<Page['locator']> => p.locator('section.mantine-Modal-content')

/** The save dot's state in the record's modal. */
const dot = (p: Page): Promise<string | null> =>
  p.locator('[role=status][data-state]').last().getAttribute('data-state')

/** Opens a record through a deep link pasted into the app. */
async function openLink(p: Page, path: string): Promise<void> {
  const company = await p.evaluate(async () => {
    const info = await window.stempy.session.get()
    return info?.companies.find((c) => c.id === info.companyId)?.code
  })
  await app!.evaluate(
    async ({ clipboard }, link) => clipboard.writeText(link),
    `stempy://${company}${path}`
  )
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await p.keyboard.press(`${MOD}+v`)
}

test('a discount above the limit is saved with a supervisor PIN', async () => {
  await openLink(page, `/r/salesInvoice/${invoiceId}`)
  const record = modal(page).first()
  const discount = record.locator('[data-section="discount"]')
  await expect(discount).toBeVisible()

  // The reason first, from the lookup's picker (enabled DISCOUNT codes).
  const reason = discount.getByLabel('Discount reason', { exact: true })
  await reason.click()
  await reason.pressSequentially('E2E')
  await page.getByRole('option', { name: new RegExp(`^${REASON}`) }).click()
  await expect(reason).toHaveValue(REASON)

  // 15 % against the cashier's 5 %: the save is refused for approval only.
  const percent = discount.getByLabel('Discount %', { exact: true })
  await percent.fill('15')
  await percent.press('Tab')
  const dialog = page.locator('form[data-approval]')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('[data-ask="discountPercent"]')).toContainText('Discount %')
  await expect(dialog.locator('[data-ask="discountPercent"]')).toContainText('15')

  const userNo = dialog.getByLabel("Supervisor's user number")
  const pin = dialog.getByLabel('PIN')
  const approve = dialog.getByRole('button', { name: 'Approve' })

  // A wrong PIN stays in the dialog, the PIN emptied.
  await userNo.fill(SUPERVISOR)
  await pin.fill('0000')
  await approve.click()
  await expect(dialog.locator('.mantine-Alert-root')).toBeVisible()
  await expect(pin).toHaveValue('')
  await expect(dialog).toBeVisible()

  // An approver whose own limit does not cover it: also in the dialog.
  await userNo.fill(CASHIER)
  await pin.fill(PIN[CASHIER])
  await approve.click()
  await expect(dialog.locator('.mantine-Alert-root')).toContainText(CASHIER)
  await expect(dialog).toBeVisible()

  // The supervisor's PIN: saved, with them as the approver.
  await userNo.fill(SUPERVISOR)
  await pin.fill(PIN[SUPERVISOR])
  await approve.click()
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => dot(page)).toBe('saved')

  const saved = await call(admin, 'GET', `/sales/invoices/${invoiceId}`)
  expect(saved.discountPercent).toMatch(/^15(\.0+)?$/)
  expect(saved.discountReasonCode).toBe(REASON)
  expect(saved.discountApprovedByUserId).toBe(supervisor.id)
  await page.keyboard.press('Escape')
})
