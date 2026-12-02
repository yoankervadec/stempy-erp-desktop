import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, launch, MOD, needsServer } from './app'

/**
 * Keyboard-first: the focus is always somewhere useful. Read-only (records are
 * opened and closed, nothing is typed into them).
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

/** What has the focus: a grid, a field (by its label), or another element. */
const focused = (p: Page): Promise<string> =>
  p.evaluate(() => {
    const a = document.activeElement as HTMLElement | null
    if (!a || a === document.body) return 'body'
    if (a.matches('table[data-page-focus]')) return 'grid'
    return a.getAttribute('aria-label') ?? a.tagName
  })

test('a list takes the focus on its grid: the arrows work at once', async () => {
  await goTo(page, 'Customers')
  await expect.poll(() => focused(page)).toBe('grid')
})

test('a record opens on its first editable field, and Escape gives the grid back', async () => {
  await goTo(page, 'Customers')
  await expect.poll(() => focused(page)).toBe('grid')
  await page.keyboard.press('Enter')
  await expect(page.locator('section.mantine-Modal-content')).toHaveCount(1)
  await expect.poll(() => focused(page)).toBe('Name')
  await page.keyboard.press('Escape')
  await expect(page.locator('section.mantine-Modal-content')).toHaveCount(0)
  await expect.poll(() => focused(page)).toBe('grid')
})

test('a record opened over another gives the focus back to it when closed', async () => {
  await goTo(page, 'Customers')
  await expect.poll(() => focused(page)).toBe('grid')
  await page.keyboard.press('Enter')
  await expect.poll(() => focused(page)).toBe('Name')
  await page.getByRole('button', { name: 'Open record' }).first().click()
  await expect(page.locator('section.mantine-Modal-content')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(page.locator('section.mantine-Modal-content')).toHaveCount(1)
  await expect.poll(() => focused(page)).toBe('Name')
  await page.keyboard.press('Escape')
  await expect.poll(() => focused(page)).toBe('grid')
})

test('a command from the command bar gives the focus back where it was', async () => {
  await goTo(page, 'Customers')
  await expect.poll(() => focused(page)).toBe('grid')
  await page.keyboard.press(`${MOD}+k`)
  await page.keyboard.insertText('Copy link')
  await page.keyboard.press('Enter')
  await expect.poll(() => focused(page)).toBe('grid')
})

test('a report opens on its first parameter', async () => {
  await goTo(page, 'Trial balance')
  await expect.poll(() => focused(page)).toBe('From')
})
