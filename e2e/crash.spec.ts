import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { clipboardText, goTo, grid, launch, needsServer } from './app'

/**
 * The error boundaries (shell/ErrorBoundary.tsx): a part that fails to draw shows
 * the error in its place, and the rest of the window still works. The failures are
 * forced (platform/faults.ts). Read-only: it opens a company's card, writes nothing.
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

const modal = (p: Page): Locator => p.locator('section.mantine-Modal-content').last()

async function setFaults(scopes: string[]): Promise<void> {
  await page.evaluate((s) => {
    window.stempyFaults = s
  }, scopes)
}

/** Opens the first company's card (its form may be made to fail: no wait on its content). */
async function openCompany(): Promise<void> {
  await goTo(page, 'Company settings')
  await grid(page).locator('tbody tr').first().locator('td').first().locator('span').click()
  await expect(modal(page)).toBeVisible()
}

test('a tab that fails shows the error; the record, its other tabs and the app still work', async () => {
  await openCompany()
  await setFaults(['tab:company.logo'])
  await modal(page).getByRole('tab', { name: 'Logo' }).click()

  const crash = modal(page).locator('[data-crash="part"]')
  await expect(crash).toBeVisible()
  await expect(crash).toContainText('Forced failure in tab:company.logo')
  await expect(crash).toContainText('The rest of the application still works')

  // Copy diagnostics: the error first, and the main process logged it.
  await app.evaluate(({ clipboard }) => clipboard.writeText(''))
  await crash.getByRole('button', { name: 'Copy diagnostics' }).click()
  await expect(page.getByText('Diagnostics copied', { exact: false })).toBeVisible()
  const text = await clipboardText(app)
  expect(text).toContain('ForcedFault: Forced failure in tab:company.logo')
  expect(text).toMatch(/\[renderer\] Render error \(caught by a boundary\): ForcedFault/)

  // Try again, the fault gone: the panel draws.
  await setFaults([])
  await crash.getByRole('button', { name: 'Try again' }).click()
  await expect(crash).toBeHidden()

  // The other tab and the menu were never affected.
  await modal(page).getByRole('tab', { name: 'Details' }).click()
  await expect(modal(page).locator('[data-field]').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(modal(page)).toBeHidden()
  await goTo(page, 'Customers')
})

test('a record whose form fails keeps its modal: the error inside, Escape closes it', async () => {
  await setFaults(['record:company'])
  await openCompany()
  const crash = modal(page).locator('[data-crash="record"]')
  await expect(crash).toBeVisible()
  await expect(crash).toContainText('Forced failure in record:company')
  await setFaults([])
  await page.keyboard.press('Escape')
  await expect(modal(page)).toBeHidden()
  await expect(grid(page)).toBeVisible()
})
