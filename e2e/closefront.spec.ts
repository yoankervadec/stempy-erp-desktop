import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, grid, launch, MOD, needsServer } from './app'

/**
 * File > Close (Cmd+W, Ctrl+W) closes what is in front: the command bar, then each
 * record, then the window. Read-only; needs customer CA000001 with invoice INV-000005.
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

/** Runs File > Close for the window showing `url`, as its Cmd+W would. */
async function closeItem(url: string): Promise<void> {
  await app.evaluate(({ BrowserWindow, Menu }, u) => {
    const window = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL() === u)!
    window.focus()
    const items = Menu.getApplicationMenu()!.items.flatMap((m) => m.submenu?.items ?? [])
    items.find((i) => i.accelerator === 'CmdOrCtrl+W')!.click()
  }, url)
}

const windowCount = (): Promise<number> =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)

test('Cmd+W closes the command bar, then each record, then the window', async () => {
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
  await page.getByText('INV-000005').first().click()
  await expect(modals).toHaveCount(2)
  await page.keyboard.press(`${MOD}+k`)
  const bar = page.getByRole('dialog', { name: 'Search pages and commands' })
  await expect(bar).toBeVisible()

  await closeItem(page.url())
  await expect(bar).toBeHidden()
  await expect(modals).toHaveCount(2)
  await closeItem(page.url())
  await expect(modals).toHaveCount(1)
  await expect(modals.first()).toContainText('Customer CA000001')
  await closeItem(page.url())
  await expect(modals).toHaveCount(0)

  // Nothing over the page: the window closes (a table window here, to keep the main one).
  const before = await windowCount()
  const opened = app.waitForEvent('window')
  await page.getByRole('button', { name: 'Open the table in its own window' }).click()
  const other = await opened
  await other.getByRole('button', { name: /Keep on top|Stop keeping on top/ }).waitFor()
  await expect.poll(windowCount).toBe(before + 1)
  await closeItem(other.url())
  await expect.poll(windowCount).toBe(before)
})
