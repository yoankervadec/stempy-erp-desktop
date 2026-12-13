import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, grid, launch, needsServer } from './app'

/**
 * Escape in a changed field puts back the value it had on entry, and leaves the record
 * open; unchanged, Escape closes it. Nothing is saved: read-only on the data (a failure
 * puts the value back before closing).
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

const modals = (p: Page): ReturnType<Page['locator']> => p.locator('section.mantine-Modal-content')
const dot = (p: Page): Promise<string | null> =>
  p.locator('[role=status][data-state]').last().getAttribute('data-state')

test('Escape puts back what the field held on entry; a second Escape closes the record', async () => {
  await goTo(page, 'Customers')
  await grid(page).locator('tbody tr').first().locator('td').first().locator('span').click()
  await expect(modals(page)).toHaveCount(1)
  // The record puts the focus in a field as it opens: typed before, the change would be
  // left (and saved) as it moves.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.activeElement instanceof HTMLInputElement &&
          !!document.activeElement.closest('form')
      )
    )
    .toBe(true)
  const contact = page.getByLabel('Contact', { exact: true })
  const before = await contact.inputValue()

  try {
    await contact.click()
    // Leaving the first field saves on the page's next tick: after it, not with the
    // change typed here (the page's timers run in order).
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 20)))
    await contact.fill(`${before} changed`)
    await expect.poll(() => dot(page)).toBe('unsaved')
    await page.keyboard.press('Escape')
    await expect(contact).toHaveValue(before)
    await expect(modals(page)).toHaveCount(1)
    await expect.poll(() => dot(page)).not.toBe('unsaved')
    await expect.poll(() => contact.evaluate((el) => document.activeElement === el)).toBe(true)

    // Twice changed in one visit: back to the value on entry, not the one in between.
    await contact.fill('one')
    await contact.fill('two')
    await page.keyboard.press('Escape')
    await expect(contact).toHaveValue(before)
  } finally {
    // Whatever failed, nothing to save as the record closes: the data stays as it was.
    await contact.fill(before)
  }
  await page.keyboard.press('Escape')
  await expect(modals(page)).toHaveCount(0)
})
