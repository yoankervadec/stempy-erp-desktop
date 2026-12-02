import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, grid, launch, needsServer } from './app'

/**
 * Writes to the server: runs only with STEMPY_E2E_WRITE=1. It changes the first
 * customer's Contact and puts it back, so the data ends as it was (two history
 * entries more).
 */
needsServer()
test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launch())
})
test.afterAll(async () => {
  await app?.close()
})

/** The save dot's state in the front modal. */
const dot = (p: Page): Promise<string | null> =>
  p.locator('[role=status][data-state]').last().getAttribute('data-state')

test('a change is saved on leaving the field, and put back', async () => {
  await goTo(page, 'Customers')
  await grid(page).locator('tbody tr').first().locator('td').first().locator('span').click()
  const contact = page.getByLabel('Contact', { exact: true })
  const before = await contact.inputValue()
  const marker = `e2e ${Date.now()}`

  await contact.fill(marker)
  await expect.poll(() => dot(page)).toBe('unsaved')
  await contact.press('Tab')
  await expect.poll(() => dot(page)).toBe('saved')

  // Reopened, the record is read again from the server.
  await page.keyboard.press('Escape')
  await grid(page).locator('tbody tr').first().locator('td').first().locator('span').click()
  await expect(page.getByLabel('Contact', { exact: true })).toHaveValue(marker)

  await page.getByLabel('Contact', { exact: true }).fill(before)
  await page.getByLabel('Contact', { exact: true }).press('Tab')
  await expect.poll(() => dot(page)).toBe('saved')
  await page.keyboard.press('Escape')
})
