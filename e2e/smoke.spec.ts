import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { clipboardText, goTo, grid, isMac, launch, MOD, needsServer } from './app'

/**
 * Read-only smoke tests: nothing here changes the server's data. They need
 * customers, sales invoices and a chart of accounts with postings (the dev data).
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

test('signs in and builds the menu from /meta', async () => {
  await expect(page.locator('nav')).toBeVisible()
  await expect(page.locator('nav button').first()).toBeVisible()
})

test('a list: rows from the server, selection and copy as a table', async () => {
  await goTo(page, 'Customers')
  const rows = grid(page).locator('tbody tr')
  await expect(rows.first()).toBeVisible()
  await rows.first().locator('td').nth(1).click()
  await page.keyboard.press(`${MOD}+a`)
  await expect(grid(page).locator('tbody tr[data-selected]')).toHaveCount(await rows.count())
  await page.keyboard.press(`${MOD}+c`)
  await expect.poll(() => clipboardText(app)).toMatch(/^Customer no\.\t/)
})

test('a record opens in a modal; a reference opens over it; Escape closes one', async () => {
  await goTo(page, 'Sales invoices')
  // A numbered invoice: a draft has no number yet, so nothing to click in its first cell.
  await grid(page)
    .locator('tbody tr', { hasText: /INV-\d+/ })
    .first()
    .locator('td')
    .first()
    .locator('span')
    .click()
  const modals = page.locator('section.mantine-Modal-content')
  await expect(modals).toHaveCount(1)
  await page.getByRole('button', { name: 'Open record' }).first().click()
  await expect(modals).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(modals).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(modals).toHaveCount(0)
})

test('a report runs from its parameters, with totals', async () => {
  await goTo(page, 'Trial balance')
  await page.getByLabel('From', { exact: true }).fill('2026-01-01')
  await page.getByLabel('To', { exact: true }).fill('2026-12-31')
  await page.getByLabel('To', { exact: true }).press('Enter')
  await expect(grid(page).locator('tbody tr').first()).toBeVisible()
  await expect(grid(page).locator('tfoot')).toContainText('Total')
  expect(await page.evaluate(() => location.hash)).toContain('from=2026-01-01')
  // Money in the currency the answer names (CAD in the dev company).
  await expect(grid(page).locator('tfoot')).toContainText('$')
})

test("a report's account is picked from the accounts that aren't headings", async () => {
  await goTo(page, 'Account ledger')
  const account = page.getByLabel('Account no.', { exact: true })
  await account.fill('1')
  const options = page.getByRole('option')
  await expect(options.first()).toBeVisible()
  // An option reads "1010 Bank"; picking it puts the number in the param.
  const shown = await options.first().innerText()
  await options.first().click()
  await expect(account).not.toHaveValue('1')
  const picked = await account.inputValue()
  expect(picked).not.toBe('')
  expect(shown.startsWith(picked)).toBe(true)
  expect(shown.length).toBeGreaterThan(picked.length)
  // Typing by hand still works.
  await account.fill('9999')
  await expect(account).toHaveValue('9999')
})

test('back and forward between pages', async () => {
  await goTo(page, 'Customers')
  await goTo(page, 'Product categories')
  await page.locator('h1').click()
  await page.keyboard.press(isMac ? 'Meta+BracketLeft' : 'Alt+ArrowLeft')
  await expect(page.locator('h1').first()).toHaveText(/Customers/)
  await page.keyboard.press(isMac ? 'Meta+BracketRight' : 'Alt+ArrowRight')
  await expect(page.locator('h1').first()).toHaveText(/Product categories/)
})

test('a deep link pasted on a page opens it', async () => {
  await goTo(page, 'Customers')
  // The current company's code, from the session the app holds.
  const company = await page.evaluate(async () => {
    const info = await window.stempy.session.get()
    return info?.companies.find((c) => c.id === info.companyId)?.code
  })
  await app.evaluate(
    async ({ clipboard }, link) => clipboard.writeText(link),
    `stempy://${company}/r/productCategory`
  )
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press(`${MOD}+v`)
  await expect(page.locator('h1').first()).toHaveText(/Product categories/)
})
