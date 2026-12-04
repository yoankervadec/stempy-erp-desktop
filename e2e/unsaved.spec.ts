import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, grid, launch, MOD, needsServer } from './app'

/**
 * The unsaved-changes guard, read-only: the change is one the server refuses (a
 * required name left empty), so nothing is ever written.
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

const question = (p: Page): ReturnType<Page['getByRole']> =>
  p.getByRole('dialog', { name: 'Discard your changes?' })

/** Asks for another page through the command bar, over the open record. */
async function goElsewhere(p: Page): Promise<void> {
  await p.keyboard.press(`${MOD}+k`)
  await p.keyboard.insertText('Product categories')
  await p.keyboard.press('Enter')
}

test('leaving a page with a refused change asks first; staying keeps it, discarding leaves', async () => {
  await goTo(page, 'Customers')
  await grid(page).locator('tbody tr').first().locator('td').first().locator('span').click()
  const name = page.getByLabel('Name', { exact: true })
  const before = await name.inputValue()
  await name.fill('')
  await name.press('Tab')
  // The server refuses it (the focus goes back to the field): only then move.
  await expect(name).toHaveAttribute('aria-invalid', 'true')

  await goElsewhere(page)
  await expect(question(page)).toBeVisible()
  await question(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(question(page)).toBeHidden()
  await expect(page.locator('h1').first()).toHaveText(/Customers/)
  await expect(name).toHaveValue('')

  await goElsewhere(page)
  await question(page).getByRole('button', { name: 'Discard' }).click()
  await expect(page.locator('h1').first()).toHaveText(/Product categories/)

  // Nothing was written: the customer is as it was.
  await goTo(page, 'Customers')
  await grid(page).locator('tbody tr').first().locator('td').first().locator('span').click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(before)
  await page.keyboard.press('Escape')
})

test('a page with nothing unsaved is left without a question', async () => {
  await goTo(page, 'Customers')
  await grid(page).locator('tbody tr').first().locator('td').first().locator('span').click()
  await expect(page.getByLabel('Name', { exact: true })).toBeVisible()
  await goElsewhere(page)
  await expect(page.locator('h1').first()).toHaveText(/Product categories/)
  await expect(question(page)).toHaveCount(0)
})
