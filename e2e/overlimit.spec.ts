import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { call, findOne, signIn, type Json } from './api'
import { e2eUser, launch, needsServer, openLink } from './app'

/**
 * Over the saver's limit (API_GUIDE 13e, CLIENT_UPDATES 2026-12-12): an invoice
 * discount above the user's limit is refused with 422 OVER_LIMIT on its field,
 * shown like any field error. There is no approval in the back office.
 *
 * Writes to the server: runs only with STEMPY_E2E_WRITE=1. As STEMPY_E2E_USER
 * (who must hold every permission) it sets up, and reuses on later runs:
 * - role E2E_CASHIER (line and document discount limit 5 %);
 * - user E2E_CASHIER in the request's company, with a new random password each
 *   run, English;
 * - the DISCOUNT reason code E2E_DISC.
 * The draft invoice it makes is deleted, and the user is disabled at the end
 * (users are never deleted).
 */
needsServer()
test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')

const CASHIER = 'E2E_CASHIER'
const REASON = 'E2E_DISC'
const PERMISSIONS = [
  'sales.invoice.read',
  'sales.invoice.create',
  'sales.invoice.update',
  'sales.invoice.delete',
  'staff.employee.read',
  'masterdata.customer.read',
  'masterdata.product.read',
  'masterdata.productCategory.read',
  'masterdata.currency.read',
  'masterdata.unitOfMeasure.read',
  'pricing.price.read',
  'pricing.reasonCode.read'
]

/** Creates the row, or brings the existing one (found by `key`) to these values. */
async function upsert(token: string, path: string, key: string, values: Json): Promise<Json> {
  const row = await findOne(token, path, key, values[key])
  if (!row) return call(token, 'POST', path, values)
  // The key is create-only: left out of the update.
  const rest = Object.fromEntries(Object.entries(values).filter(([k]) => k !== key))
  return call(token, 'PATCH', `${path}/${String(row.id)}`, { version: row.version, ...rest })
}

let admin: string
let password: string
let invoiceId: number | null = null
let app: ElectronApplication | undefined
let page: Page

test.beforeAll(async () => {
  admin = await signIn(e2eUser().userNo, e2eUser().password)
  const role = await upsert(admin, '/access/roles', 'code', {
    code: CASHIER,
    name: 'E2E cashier',
    isEnabled: true,
    permissions: PERMISSIONS
  })
  await upsert(admin, '/pricing/discount-limits', 'roleId', {
    roleId: role.id,
    maxLineDiscountPercent: '5',
    maxDocumentDiscountPercent: '5'
  })
  await upsert(admin, '/pricing/reason-codes', 'code', {
    code: REASON,
    name: 'E2E discount',
    kind: 'DISCOUNT',
    isEnabled: true
  })
  const user = await upsert(admin, '/access/users', 'userNo', {
    userNo: CASHIER,
    name: CASHIER,
    isEnabled: true
  })
  password = randomBytes(12).toString('hex')
  await call(admin, 'POST', `/access/users/${String(user.id)}/password`, { password })
  await call(admin, 'PUT', `/access/members/${String(user.id)}`, {
    isEnabled: true,
    roles: [CASHIER]
  })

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
  const token = await signIn(CASHIER, password)
  await call(token, 'PATCH', '/auth/me', { language: 'en' })
  const fresh = await call(token, 'GET', '/sales/invoices/new')
  const invoice = await call(token, 'POST', '/sales/invoices', {
    customerId: customer.id,
    invoiceDate: fresh.invoiceDate,
    dueDate: fresh.dueDate ?? fresh.invoiceDate,
    customerReference: `e2e over limit ${Date.now()}`,
    lines: [{ productId: product.id, quantity: '1' }]
  })
  invoiceId = invoice.id as number
  await call(token, 'POST', '/auth/logout')

  ;({ app, page } = await launch({ userNo: CASHIER, password }))
})

test.afterAll(async () => {
  await app?.close()
  if (!admin) return
  if (invoiceId !== null) {
    const invoice = await call(admin, 'GET', `/sales/invoices/${invoiceId}`)
    await call(admin, 'DELETE', `/sales/invoices/${invoiceId}?version=${String(invoice.version)}`)
  }
  const user = await findOne(admin, '/access/users', 'userNo', CASHIER)
  if (user?.isEnabled) {
    await call(admin, 'PATCH', `/access/users/${String(user.id)}`, {
      version: user.version,
      isEnabled: false
    })
  }
})

const modal = (p: Page): ReturnType<Page['locator']> => p.locator('section.mantine-Modal-content')

test('a discount above the limit is refused on its field, with no approval dialog', async () => {
  await openLink(app!, page, `/r/salesInvoice/${invoiceId}`)
  const record = modal(page).first()
  const discount = record.locator('[data-section="discount"]')
  await expect(discount).toBeVisible()

  // The reason first, from the lookup's picker (enabled DISCOUNT codes).
  const reason = discount.getByLabel('Discount reason', { exact: true })
  await reason.click()
  await reason.pressSequentially('E2E')
  await page.getByRole('option', { name: new RegExp(`^${REASON}`) }).click()
  await expect(reason).toHaveValue(REASON)

  // 15 % against the cashier's 5 %: refused on the field itself.
  const percent = discount.getByLabel('Discount %', { exact: true })
  await percent.fill('15')
  await percent.press('Tab')
  await expect(percent).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('form[data-approval]')).toHaveCount(0)

  // Nothing saved; the server's refusal is OVER_LIMIT on that field.
  const stored = await call(admin, 'GET', `/sales/invoices/${invoiceId}`)
  expect(String(stored.discountPercent ?? '')).not.toMatch(/^15(\.0+)?$/)
  const token = await signIn(CASHIER, password)
  try {
    const refusal = await call(token, 'PATCH', `/sales/invoices/${invoiceId}`, {
      version: stored.version,
      discountReasonCode: REASON,
      discountPercent: '15'
    }).then(
      () => null,
      (e: unknown) => e
    )
    expect(refusal).toBeInstanceOf(Error)
    expect(String(refusal)).toContain(': 422 ')
    expect(String(refusal)).toContain('"OVER_LIMIT"')
    expect(String(refusal)).toContain('"discountPercent"')
  } finally {
    await call(token, 'POST', '/auth/logout')
  }
  await page.keyboard.press('Escape')
})
