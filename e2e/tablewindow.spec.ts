import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, launch, needsServer } from './app'

/**
 * A list in a window of its own: kept on top until its pin says otherwise, one
 * choice for every table window. Changes the test user's preference (put back).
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

/** Whether the native window showing this page floats above the others. */
async function onTop(window: Page): Promise<boolean> {
  const url = window.url()
  return app.evaluate(
    ({ BrowserWindow }, u) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL() === u)!
        .isAlwaysOnTop(),
    url
  )
}

async function openTableWindow(): Promise<Page> {
  const opened = app.waitForEvent('window')
  await page.getByRole('button', { name: 'Open the table in its own window' }).click()
  const window = await opened
  await window.getByRole('button', { name: 'Keep on top' }).waitFor()
  return window
}

test('a table window stays on top until unpinned, and the next one opens as it was left', async () => {
  await goTo(page, 'Customers')
  let table = await openTableWindow()
  const pin = table.getByRole('button', { name: 'Keep on top' })
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => onTop(table)).toBe(true)

  await pin.click()
  await expect(pin).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => onTop(table)).toBe(false)
  await table.close()

  // The choice is kept: the next table window is a normal one.
  table = await openTableWindow()
  const next = table.getByRole('button', { name: 'Keep on top' })
  await expect(next).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => onTop(table)).toBe(false)

  // Back to on top, for the next run.
  await next.click()
  await expect(next).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => onTop(table)).toBe(true)
  await table.close()
})
