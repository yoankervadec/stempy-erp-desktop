import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { goTo, launch, needsServer } from './app'

/**
 * Exports, read-only: the Save dialog is answered by the test (a file in a
 * temporary folder), so no native dialog opens. "Open in Excel" is not run: it
 * would open Excel.
 */
needsServer()

let app: ElectronApplication
let page: Page
let folder: string

test.beforeAll(async () => {
  ;({ app, page } = await launch())
  folder = mkdtempSync(join(tmpdir(), 'stempy-e2e-export-'))
})
test.afterAll(async () => {
  await app?.close()
  if (folder) rmSync(folder, { recursive: true, force: true })
})

/** The next Save dialog answers this path, and says what it was offered. */
async function answerSaveDialog(path: string): Promise<void> {
  await app.evaluate(({ dialog }, filePath) => {
    const g = globalThis as { offeredName?: string }
    dialog.showSaveDialog = (async (...args: unknown[]) => {
      const options = args[args.length - 1] as { defaultPath?: string }
      g.offeredName = options.defaultPath?.split(/[/\\]/).pop()
      return { canceled: false, filePath }
    }) as typeof dialog.showSaveDialog
  }, path)
}

const offeredName = (): Promise<string | undefined> =>
  app.evaluate(() => (globalThis as { offeredName?: string }).offeredName)

async function exportAs(item: string): Promise<void> {
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

test("a list exports as xlsx, named by the server's file name", async () => {
  await goTo(page, 'Customers')
  const file = join(folder, 'customers.xlsx')
  await answerSaveDialog(file)
  await exportAs('Excel (.xlsx)...')
  await expect(page.getByText('Saved: Customers ')).toBeVisible()
  await expect.poll(() => existsSync(file)).toBe(true)
  // An xlsx is a zip.
  expect(readFileSync(file).subarray(0, 2).toString()).toBe('PK')
  expect(await offeredName()).toMatch(/^Customers \d{4}-\d{2}-\d{2}\.xlsx$/)
})

test('a report exports its run as csv', async () => {
  await goTo(page, 'Trial balance')
  await page.getByLabel('From', { exact: true }).fill('2026-01-01')
  await page.getByLabel('To', { exact: true }).fill('2026-12-31')
  await page.getByLabel('To', { exact: true }).press('Enter')
  const file = join(folder, 'trial.csv')
  await answerSaveDialog(file)
  await exportAs('CSV (.csv)...')
  await expect.poll(() => existsSync(file)).toBe(true)
  const text = readFileSync(file, 'utf8')
  expect(text.split('\n')[0]).toContain('Account no.')
})
