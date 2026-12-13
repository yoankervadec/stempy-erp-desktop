import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { goTo, grid, isMac, launch, needsServer } from './app'

/**
 * Back to a list opens it as it was left: its search, the cursor's row, the scroll; a
 * new visit opens it afresh. Read-only. Needs the sample product categories of
 * infinite.spec.ts ("Sample category nnn"), else skips.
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

const viewport = (p: Page): Locator =>
  grid(p).locator('xpath=ancestor::*[contains(@class, "mantine-ScrollArea-viewport")][1]')
const search = (p: Page): Locator => p.getByRole('textbox', { name: 'Search', exact: true })
const cursorRow = (p: Page): Promise<string | null> =>
  grid(p).locator('tbody tr[data-active]').getAttribute('data-row')
const back = (): Promise<void> => page.keyboard.press(isMac ? 'Meta+BracketLeft' : 'Alt+ArrowLeft')

test('Back to a list: its search, cursor and scroll as they were; a new visit starts afresh', async () => {
  await goTo(page, 'Product categories')
  await search(page).fill('Sample category')
  const rows = grid(page).locator('tbody tr')
  await expect(rows.first()).toContainText('Sample category')
  test.skip((await rows.count()) < 60, 'needs the sample product categories (infinite.spec.ts)')

  // The cursor on row 40, the rows scrolled past the first ones.
  await viewport(page).evaluate((el) => (el.scrollTop = 900))
  await rows.nth(40).locator('td').nth(1).click()
  await expect.poll(() => cursorRow(page)).toBe('40')
  const scrolled = await viewport(page).evaluate((el) => el.scrollTop)
  expect(scrolled).toBeGreaterThan(0)

  await goTo(page, 'Customers')
  await expect(page.locator('h1').first()).toHaveText(/Customers/)
  await back()
  await expect(page.locator('h1').first()).toHaveText(/Product categories/)
  await expect(search(page)).toHaveValue('Sample category')
  await expect.poll(() => cursorRow(page)).toBe('40')
  await expect
    .poll(() => viewport(page).evaluate((el) => el.scrollTop))
    .toBeGreaterThanOrEqual(scrolled - 2)
  expect(await viewport(page).evaluate((el) => el.scrollTop)).toBeLessThanOrEqual(scrolled + 2)

  // Opened anew (the menu, the command bar): at the top, as its saved view has it.
  await goTo(page, 'Customers')
  await goTo(page, 'Product categories')
  await expect(search(page)).toHaveValue('')
  await expect.poll(() => cursorRow(page)).toBe('0')
  expect(await viewport(page).evaluate((el) => el.scrollTop)).toBe(0)
})
