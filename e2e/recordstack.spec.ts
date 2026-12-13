import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, grid, launch, needsServer } from './app'

/**
 * Stacked large records look like a stack of cards: each one lower and wider than the
 * one under it, all ending at the same bottom, so only a strip along the top of the
 * ones under it shows. Read-only; needs a customer with posted invoice INV-000005.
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

test('records under the front one show only as strips along its top', async () => {
  await goTo(page, 'Customers')
  await grid(page).locator('tbody tr').first().locator('td').first().locator('span').first().click()
  const modals = page.locator('section.mantine-Modal-content')
  await expect(modals).toHaveCount(1)
  await page.getByText('INV-000005').first().click()
  await expect(modals).toHaveCount(2)
  await modals.nth(1).getByRole('button', { name: 'Open record' }).first().click()
  await expect(modals).toHaveCount(3)
  await expect(modals.nth(2)).toContainText('Customer')
  await page.waitForTimeout(300)

  const boxes = await modals.evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    })
  )
  for (let i = 1; i < boxes.length; i++) {
    const [under, over] = [boxes[i - 1], boxes[i]]
    expect(over.top - under.top).toBeCloseTo(8, 0)
    expect(under.left - over.left).toBeCloseTo(12, 0)
    expect(over.right - under.right).toBeCloseTo(12, 0)
    expect(over.bottom).toBeCloseTo(under.bottom, 0)
  }
  // The ones under it show neither title nor content.
  for (const i of [0, 1]) {
    await expect(modals.nth(i).locator('.mantine-Modal-header')).toBeHidden()
  }
  await page.keyboard.press('Escape')
  await expect(modals).toHaveCount(2)
  await expect(modals.nth(1).locator('.mantine-Modal-header')).toBeVisible()
})

test('a record of the same kind opens over the others, from a record list', async () => {
  // Product PR0001, its category, then another product from the category's products.
  await goTo(page, 'Products')
  await grid(page)
    .locator('tbody tr')
    .filter({ hasText: 'PR0001' })
    .first()
    .locator('td')
    .first()
    .locator('span')
    .first()
    .click()
  const modals = page.locator('section.mantine-Modal-content')
  await expect(modals).toHaveCount(1)
  await modals.nth(0).getByRole('button', { name: 'Open record' }).first().click()
  await expect(modals).toHaveCount(2)
  await modals.nth(1).getByText('PR0002').click()
  await expect(modals).toHaveCount(3)
  await expect(modals.nth(2)).toContainText('Product PR0002')
  // Back down the stack: the category, then the first product, as they were.
  await page.keyboard.press('Escape')
  await expect(modals).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(modals).toHaveCount(1)
  await expect(modals.nth(0)).toContainText('Product PR0001')
  await page.keyboard.press('Escape')
  await expect(modals).toHaveCount(0)
})
