import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { goTo, grid, launch, needsServer } from './app'

/**
 * PDFs, read-only: a report's and an invoice's in the preview window, a list's
 * saved (the Save dialog answered by the test). Needs the server's PDF service.
 */
needsServer()

let app: ElectronApplication
let page: Page
let folder: string

test.beforeAll(async () => {
  ;({ app, page } = await launch())
  folder = mkdtempSync(join(tmpdir(), 'stempy-e2e-print-'))
})
test.afterAll(async () => {
  await app?.close()
  if (folder) rmSync(folder, { recursive: true, force: true })
})

/** Runs `open` and gives the preview window it opened, once its PDF is loaded. */
async function preview(open: () => Promise<void>): Promise<Page> {
  const opened = app.waitForEvent('window')
  await open()
  const window = await opened
  await window.waitForLoadState()
  return window
}

/** The title of the native window showing this page. */
const windowTitle = (window: Page): Promise<string> =>
  app.evaluate(
    ({ BrowserWindow }, url) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL() === url)
        ?.getTitle() ?? '',
    window.url()
  )

test("a report's PDF opens in a preview window, named by the server", async () => {
  await goTo(page, 'Trial balance')
  await page.getByLabel('From', { exact: true }).fill('2026-01-01')
  await page.getByLabel('To', { exact: true }).fill('2026-12-31')
  await page.getByLabel('To', { exact: true }).press('Enter')
  await expect(grid(page).locator('tbody tr').first()).toBeVisible()
  const window = await preview(() =>
    page.getByRole('button', { name: 'Print preview', exact: true }).click()
  )
  expect(window.url()).toMatch(/^file:.*\.pdf$/)
  expect(await windowTitle(window)).toMatch(/^Trial balance .*\.pdf$/)
  // Only the PDF: nothing of the app's bridge in it.
  expect(await window.evaluate(() => 'stempy' in window)).toBe(false)
  await window.close()
})

test('a list saves as a PDF', async () => {
  await goTo(page, 'Customers')
  const file = join(folder, 'customers.pdf')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = (async () => ({
      canceled: false,
      filePath
    })) as unknown as typeof dialog.showSaveDialog
  }, file)
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('menuitem', { name: 'PDF (.pdf)...' }).click()
  await expect.poll(() => existsSync(file)).toBe(true)
  expect(readFileSync(file).subarray(0, 5).toString()).toBe('%PDF-')
})

test('an invoice prints in the language chosen, in the preview window', async () => {
  await goTo(page, 'Sales invoices')
  // A numbered invoice: a draft has no number yet, so nothing to click in its first cell.
  await grid(page)
    .locator('tbody tr', { hasText: /INV-\d+/ })
    .first()
    .locator('td')
    .first()
    .locator('span')
    .click()
  await page.getByRole('button', { name: 'Print...', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Print' })
  await dialog.getByText('Français').click()
  const window = await preview(() => dialog.getByRole('button', { name: 'Preview' }).click())
  expect(await windowTitle(window)).toMatch(/^Facture .*\.pdf$/)
  await window.close()
  await expect(dialog).toBeHidden()
  await page.keyboard.press('Escape')
})
