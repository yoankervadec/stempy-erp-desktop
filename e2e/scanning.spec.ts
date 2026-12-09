import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { call, signIn, type Json } from './api'
import { e2eUser, launch, needsServer, openLink } from './app'

/**
 * Scanning into a product picker (GET /masterdata/products/lookup?code=): a
 * scanner types the code and Enter faster than the picker's search runs. A
 * barcode and a product number (in lower case) each pick their product and Enter
 * goes on to the next cell; an unknown code says so and stays.
 *
 * Writes to the server: runs only with STEMPY_E2E_WRITE=1. It gives a product a
 * throwaway in-store barcode (EAN-13, prefix 200) and makes a draft invoice with
 * one line of it; each scan goes into a new line (ArrowDown past the last one).
 * The draft and the barcode are deleted afterwards.
 */
needsServer()
test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')

/** A valid EAN-13 in the in-store range (200...), different each run. */
function inStoreBarcode(): string {
  const body = `200${String(Date.now()).slice(-9)}`
  const sum = [...body].reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 1 : 3), 0)
  return `${body}${(10 - (sum % 10)) % 10}`
}

let admin: string
let product: Json
let barcode: Json | null = null
let invoiceId: number | null = null
let app: ElectronApplication | undefined
let page: Page

test.beforeAll(async () => {
  admin = await signIn(e2eUser().userNo, e2eUser().password)
  const products = await call(admin, 'QUERY', '/masterdata/products', {
    where: { field: 'isEnabled', op: 'equals', value: true },
    sort: [{ field: 'productNo', dir: 'asc' }],
    page: { limit: 1 }
  })
  product = (products.data as Json[])[0]
  if (!product) throw new Error('the server has no enabled product')
  barcode = await call(admin, 'POST', '/masterdata/product-barcodes', {
    productId: product.id,
    barcode: inStoreBarcode(),
    quantity: '1'
  })
  const fresh = await call(admin, 'GET', '/sales/invoices/new')
  const customers = await call(admin, 'QUERY', '/masterdata/customers', { page: { limit: 1 } })
  const customer = (customers.data as Json[])[0]
  if (!customer) throw new Error('the server has no customer')
  const invoice = await call(admin, 'POST', '/sales/invoices', {
    customerId: customer.id,
    invoiceDate: fresh.invoiceDate,
    dueDate: fresh.dueDate ?? fresh.invoiceDate,
    customerReference: `e2e scanning ${Date.now()}`,
    lines: [{ productId: product.id, quantity: '1' }]
  })
  invoiceId = invoice.id as number
  ;({ app, page } = await launch())
})

test.afterAll(async () => {
  await app?.close()
  if (!admin) return
  if (invoiceId !== null) {
    const invoice = await call(admin, 'GET', `/sales/invoices/${invoiceId}`)
    await call(admin, 'DELETE', `/sales/invoices/${invoiceId}?version=${String(invoice.version)}`)
  }
  if (barcode) {
    const row = await call(admin, 'GET', `/masterdata/product-barcodes/${String(barcode.id)}`)
    await call(
      admin,
      'DELETE',
      `/masterdata/product-barcodes/${String(barcode.id)}?version=${String(row.version)}`
    )
  }
})

/** The input of a line's cell (the product is the first column). */
const cell = (p: Page, line: number, col = 0): ReturnType<Page['locator']> =>
  p
    .locator(`table[data-collection="lines"] td[data-line="${line}"][data-col="${col}"]`)
    .locator('input:not([type=hidden])')

/** The save dot's state in the record's modal. */
const dot = (p: Page): Promise<string | null> =>
  p.locator('[role=status][data-state]').last().getAttribute('data-state')

/** What the server has on a line of the draft. */
async function storedLine(line: number): Promise<Json> {
  const invoice = await call(admin, 'GET', `/sales/invoices/${invoiceId}`)
  return (invoice.lines as Json[])[line]
}

/** A new line under the last one, its product cell focused (ArrowDown past the end). */
async function newLine(p: Page, last: number): Promise<ReturnType<Page['locator']>> {
  await cell(p, last).focus()
  await p.keyboard.press('ArrowDown')
  const input = cell(p, last + 1)
  await expect(input).toBeFocused()
  return input
}

/**
 * After a scan, Enter has gone on to the description: on to the quantity (the
 * server requires one), 1, and Enter, which leaves the cell and saves.
 */
async function enterQuantity(p: Page): Promise<void> {
  await p.keyboard.press('Enter')
  await p.keyboard.type('1')
  await p.keyboard.press('Enter')
}

/** Types as a scanner does: the code and Enter, with no pause. */
async function scan(p: Page, code: string): Promise<void> {
  await p.keyboard.type(code)
  await p.keyboard.press('Enter')
}

test('a scanned barcode picks its product and Enter goes on', async () => {
  await openLink(app!, page, `/r/salesInvoice/${invoiceId}`)
  const input = await newLine(page, 0)
  await scan(page, barcode!.barcode as string)
  await expect(input).toHaveValue(new RegExp(`^${String(product.productNo)}`))
  await expect(input).not.toBeFocused()
  await enterQuantity(page)
  await expect.poll(() => dot(page)).toBe('saved')
  expect((await storedLine(1)).productId).toBe(product.id)
})

test('an unknown code says so and stays in the cell', async () => {
  const input = await newLine(page, 1)
  await scan(page, 'E2E-NO-SUCH-CODE')
  await expect(page.locator('.mantine-Notification-root')).toContainText('E2E-NO-SUCH-CODE')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('E2E-NO-SUCH-CODE')
})

test('a product number typed in lower case picks its product', async () => {
  // In the line the unknown code was left in: selected, so the scan replaces it.
  const input = cell(page, 2)
  await expect(input).toBeFocused()
  await scan(page, String(product.productNo).toLowerCase())
  await expect(input).toHaveValue(new RegExp(`^${String(product.productNo)}`))
  await expect(input).not.toBeFocused()
  await enterQuantity(page)
  await expect.poll(() => dot(page)).toBe('saved')
  expect((await storedLine(2)).productId).toBe(product.id)
  await page.keyboard.press('Escape')
})
