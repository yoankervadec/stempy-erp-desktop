import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { clipboardText, grid, launch, MOD, needsServer } from './app'

/**
 * Links (CLIENT_UPDATES 2026-12-05): a trial balance row opens its account
 * ledger, a ledger line its journal entry, its source document column the
 * invoice; an invoice's Navigate opens its journal entries; a journal entry's
 * source no. opens its document; a figure opens a filtered list. Read-only.
 * Needs the dev data: posted invoices (receivables account 1200, as the ca-accounts setup profile gives it, in 2026).
 */
needsServer()

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launch())
})
test.afterAll(async () => {
  await app?.close()
})

/** Opens a route of the current company as a pasted deep link would. */
async function openLink(p: Page, route: string): Promise<void> {
  const company = await p.evaluate(async () => {
    const info = await window.stempy.session.get()
    return info?.companies.find((c) => c.id === info.companyId)?.code
  })
  await app.evaluate(
    async ({ clipboard }, link) => clipboard.writeText(link),
    `stempy://${company}${route}`
  )
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await p.keyboard.press(`${MOD}+v`)
}

const modals = (p: Page): ReturnType<Page['locator']> => p.locator('section.mantine-Modal-content')
const rows = (p: Page): ReturnType<Page['locator']> => grid(p).locator('tbody tr')

test('a trial balance row opens the account ledger for the same dates', async () => {
  await openLink(page, '/reports/glTrialBalance?from=2026-01-01&to=2026-12-31')
  await expect(page.locator('h1').first()).toHaveText(/Trial balance/)
  const row = rows(page).filter({ hasText: '1200' }).first()
  await row.locator('td').first().locator('span').first().click()
  await expect(page.locator('h1').first()).toHaveText(/Account ledger/)
  await expect(page.getByLabel('Account no.', { exact: true })).toHaveValue('1200')
  await expect(page.getByLabel('From', { exact: true })).toHaveValue('2026-01-01')
  await expect(page.getByLabel('To', { exact: true })).toHaveValue('2026-12-31')
  await expect(rows(page).first()).toBeVisible()
})

test('a ledger line opens its journal entry, and its source document the invoice', async () => {
  await openLink(page, '/reports/glAccountLedger?accountNo=1200&from=2026-01-01&to=2026-12-31')
  await expect(page.locator('h1').first()).toHaveText(/Account ledger/)
  const line = rows(page).filter({ hasText: 'INV-' }).first()
  // The first column's text opens the row (a double click only selects text).
  await line.locator('td').first().locator('span').first().click()
  await expect(modals(page)).toHaveCount(1)
  await expect(modals(page).first()).toContainText('Journal entry')
  await page.keyboard.press('Escape')
  await expect(modals(page)).toHaveCount(0)

  await line.getByText(/^INV-\d+$/).click()
  await expect(modals(page)).toHaveCount(1)
  await expect(modals(page).first()).toContainText('Posted sales invoice')
  await page.keyboard.press('Escape')
  await expect(modals(page)).toHaveCount(0)
})

test("an invoice's Navigate opens its journal entries, counted", async () => {
  await openLink(page, '/r/postedSalesInvoice/1')
  await expect(modals(page)).toHaveCount(1)
  await modals(page).getByRole('button', { name: 'Navigate' }).click()
  const item = page.getByRole('menuitem', { name: /^Journal entries \(\d+\)$/ })
  await expect(item).toBeVisible()
  await item.click()
  await expect(modals(page)).toHaveCount(0)
  await expect(page.locator('h1').first()).toHaveText(/Journal entries/)
  await expect(rows(page).first()).toBeVisible()
  await expect(page).toHaveURL(/filter=/)
})

test("a journal entry's source no. opens its document", async () => {
  // The list Navigate opened: its first entry came from the invoice.
  await rows(page).first().locator('td').first().locator('span').first().click()
  await expect(modals(page)).toHaveCount(1)
  await modals(page).getByRole('button', { name: 'Show' }).click()
  await expect(modals(page)).toHaveCount(2)
  await expect(modals(page).last()).toContainText('Posted sales invoice')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(modals(page)).toHaveCount(0)
})

test("an invoice's lines select and copy as a list's rows do", async () => {
  await openLink(page, '/r/postedSalesInvoice/1')
  await expect(modals(page)).toHaveCount(1)
  const line = modals(page).locator('[data-collection] tbody tr').first()
  await line
    .locator('td')
    .first()
    .click({ modifiers: [MOD] })
  await expect(line).toHaveAttribute('data-selected', 'true')
  await app.evaluate(({ clipboard }) => clipboard.writeText(''))
  await page.keyboard.press(`${MOD}+c`)
  // A header row and the selected line, tab-separated, its amounts as numbers.
  await expect.poll(async () => (await clipboardText(app)).trim().split('\n').length).toBe(2)
  expect(await clipboardText(app)).not.toContain('$')
  // Esc drops the selection; the record stays open.
  await page.keyboard.press('Escape')
  await expect(line).not.toHaveAttribute('data-selected', 'true')
  await expect(modals(page)).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(modals(page)).toHaveCount(0)
})

test('a draft invoice, with no number yet, opens from its first column', async () => {
  const filter = encodeURIComponent(
    JSON.stringify([{ field: 'status', op: 'equals', value: 'DRAFT' }])
  )
  await openLink(page, `/r/salesInvoice?filter=${filter}`)
  await expect(page.locator('h1').first()).toHaveText(/Sales invoices/)
  await expect(rows(page).first().or(page.getByText('No rows'))).toBeVisible()
  test.skip((await rows(page).count()) === 0, 'No draft invoice in the dev data')
  // Its kind: a column with a value, so no "#42" in its place.
  const link = rows(page).first().locator('td').first().locator('span').first()
  await expect(link).toHaveText(/^(Invoice|Credit note)$/)
  await link.click()
  await expect(modals(page)).toHaveCount(1)
  await expect(modals(page).first()).toContainText('Sales invoice')
  // A picked reference shows its number only; the options, a fixed width, also the name.
  const customer = modals(page).first().getByRole('combobox', { name: 'Customer' })
  await expect(customer).toHaveValue(/^\S+$/)
  // The record opens with the focus on it, its list closed; a click opens it.
  await expect(customer).toBeFocused()
  const options = page.getByRole('listbox')
  await expect(options).toBeHidden()
  await customer.click()
  await expect(options).toBeVisible()
  expect(
    (
      await options
        .locator('xpath=ancestor::div[contains(@class,"mantine-Select-dropdown")]')
        .boundingBox()
    )?.width
  ).toBe(360)
  await expect(options.getByRole('option').first()).toContainText(/\S+\s+\S+/)
  // The current choice is tinted as a selected row is.
  const chosen = options.locator('[data-checked]')
  await expect(chosen).toHaveCount(1)
  await expect(chosen).toContainText((await customer.inputValue()).trim())
  await options.hover({ position: { x: 1, y: 1 } })
  await expect(chosen).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await customer.press('Escape')
  await expect(options).toBeHidden()
  // Deleting opens it too (the value is put back with Escape).
  await customer.press('Backspace')
  await expect(options).toBeVisible()
  await customer.press('Escape')
  await expect(options).toBeHidden()
  // The draft's first field has the focus, and a combobox keeps Esc: close it by its button.
  await modals(page).first().locator('.mantine-Modal-close').click()
  await expect(modals(page)).toHaveCount(0)
})

test('a figure opens the list it counts', async () => {
  await openLink(page, '/reports/salesStatistics?from=2026-01-01&to=2026-12-31')
  await expect(page.locator('h1').first()).toHaveText(/Sales statistics/)
  await page.getByText('Invoices', { exact: true }).locator('..').getByRole('button').click()
  await expect(page.locator('h1').first()).toHaveText('Posted sales invoices')
  await expect(rows(page).first()).toBeVisible()
})

test('a link to the page under the records, filtered another way, closes them', async () => {
  // A customer's "posted invoices" FactBox link, opened from an invoice over the
  // posted invoices list: the same page, another query string.
  await openLink(page, '/r/postedSalesInvoice')
  await expect(page.locator('h1').first()).toHaveText('Posted sales invoices')
  await rows(page).first().locator('td').first().locator('span').first().click()
  await expect(modals(page)).toHaveCount(1)
  const filter = encodeURIComponent(
    JSON.stringify([{ field: 'status', op: 'equals', value: 'POSTED' }])
  )
  await openLink(page, `/r/postedSalesInvoice?filter=${filter}`)
  await expect(modals(page)).toHaveCount(0)
  await expect(page).toHaveURL(/filter=/)
})
