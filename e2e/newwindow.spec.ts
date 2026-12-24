import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, grid, launch, MOD, needsServer } from './app'

/**
 * Cmd+click (Ctrl+click off a Mac) on a link or a menu page opens it in a window of
 * its own, as a browser does; Shift+click no longer does. Read-only; needs customer
 * CA000001 with posted invoices.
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

const windowCount = (): Promise<number> =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)

test('Cmd+click on a FactBox figure opens it in a new window, Shift+click does not', async () => {
  await goTo(page, 'Customers')
  await grid(page)
    .locator('tbody tr')
    .filter({ hasText: 'CA000001' })
    .first()
    .locator('td')
    .first()
    .locator('span')
    .first()
    .click()
  const modals = page.locator('section.mantine-Modal-content')
  await expect(modals).toHaveCount(1)
  const figure = modals
    .first()
    .locator('div', { hasText: /^Posted invoices/ })
    .last()
    .getByRole('button')
  const before = await windowCount()

  const opened = app.waitForEvent('window')
  await figure.click({ modifiers: [MOD] })
  const other = await opened
  await other.waitForLoadState()
  expect(other.url()).toContain('/r/postedSalesInvoice')
  // The record stays open here.
  await expect(modals).toHaveCount(1)
  await other.close()
  await expect.poll(windowCount).toBe(before)

  // Shift+click opens it here, as a plain click does.
  await figure.click({ modifiers: ['Shift'] })
  await expect(modals).toHaveCount(0)
  await expect(page.locator('h1').first()).toHaveText('Posted sales invoices')
  expect(await windowCount()).toBe(before)
})
