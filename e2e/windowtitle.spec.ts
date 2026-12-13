import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, grid, launch, needsServer } from './app'

/** The window is named after what is in front: the page, then a record over it. */
needsServer()

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launch())
})
test.afterAll(async () => {
  await app?.close()
})

/** The native window's title, as the Window menu and the app switcher show it. */
function nativeTitle(): Promise<string> {
  return app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle())
}

test('the window title follows the page and the front record', async () => {
  await goTo(page, 'Products')
  await expect.poll(nativeTitle).toBe('Products - Stempy ERP')
  await grid(page)
    .locator('tbody tr')
    .filter({ hasText: 'PR0001' })
    .first()
    .locator('td')
    .first()
    .locator('span')
    .first()
    .click()
  await expect.poll(nativeTitle).toBe('Product PR0001 - Stempy ERP')
  const modals = page.locator('section.mantine-Modal-content')
  await modals.nth(0).getByRole('button', { name: 'Open record' }).first().click()
  await expect(modals).toHaveCount(2)
  await expect.poll(nativeTitle).toBe('Product category HW - Stempy ERP')
  await page.keyboard.press('Escape')
  await expect.poll(nativeTitle).toBe('Product PR0001 - Stempy ERP')
  await page.keyboard.press('Escape')
  await expect.poll(nativeTitle).toBe('Products - Stempy ERP')
})
