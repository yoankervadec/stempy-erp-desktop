import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { grid, launch, MOD, needsServer, openLink } from './app'

/**
 * Cmd+Up / Cmd+Down in a record opened from a list: the previous or next row's
 * record in the same modal, in the list's order and filters, loading the next rows
 * past the last; the list's cursor follows. Read-only. Needs the sample product
 * categories ZZ001 to ZZ250 (e2e/infinite.spec.ts adds them).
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

const modals = (p: Page): Locator => p.locator('section.mantine-Modal-content')
const title = (p: Page): Locator => modals(p).last().locator('.mantine-Modal-title')
const rows = (p: Page): Locator => grid(p).locator('tbody tr')

/** Product categories, filtered as a link would; the samples must be there. */
async function openCategories(p: Page, where: object[]): Promise<void> {
  const samples = await p.evaluate(async () => {
    const r = await window.stempy.api.request({
      method: 'QUERY',
      path: '/masterdata/product-categories/count',
      body: { where: { field: 'code', op: 'startsWith', value: 'ZZ' } }
    })
    return (r.body as { count: number }).count
  })
  test.skip(samples < 250, 'needs the sample product categories (e2e/infinite.spec.ts)')
  const filter = where.length ? `?filter=${encodeURIComponent(JSON.stringify(where))}` : ''
  await openLink(app, p, `/r/productCategory${filter}`)
  await expect(p.locator('h1').first()).toHaveText(/Product categories/)
  await expect(rows(p).first()).toBeVisible()
}

/** Closes every record left open. */
async function closeAll(p: Page): Promise<void> {
  for (let i = 0; i < 4 && (await modals(p).count()) > 0; i++) await p.keyboard.press('Escape')
  await expect(modals(p)).toHaveCount(0)
}

test('Cmd+Down and Cmd+Up step through a filtered list, its cursor following', async () => {
  await openCategories(page, [{ field: 'code', op: 'startsWith', value: 'ZZ2' }])
  await expect(rows(page)).toHaveCount(51)
  await rows(page).first().locator('td').first().locator('span').first().click()
  await expect(title(page)).toContainText('ZZ200')

  // The first row: nothing before it.
  await page.keyboard.press(`${MOD}+ArrowUp`)
  await expect(title(page)).toContainText('ZZ200')

  await page.keyboard.press(`${MOD}+ArrowDown`)
  await expect(title(page)).toContainText('ZZ201')
  await page.keyboard.press(`${MOD}+ArrowDown`)
  await page.keyboard.press(`${MOD}+ArrowDown`)
  await expect(title(page)).toContainText('ZZ203')
  await page.keyboard.press(`${MOD}+ArrowUp`)
  await expect(title(page)).toContainText('ZZ202')
  // One modal all along: the record changes in it.
  await expect(modals(page)).toHaveCount(1)
  // The record shown has the focus in its first field, as on opening.
  await expect(modals(page).last().locator('input').first()).toBeFocused()

  // Closed: the list's cursor is on the last record shown.
  await page.keyboard.press('Escape')
  await expect(modals(page)).toHaveCount(0)
  await expect(grid(page).locator('td[data-active]')).toBeVisible()
  await expect(grid(page).locator('tr:has(td[data-active])')).toContainText('ZZ202')

  // The last row: nothing after it.
  await rows(page).last().locator('td').first().locator('span').first().click()
  await expect(title(page)).toContainText('ZZ250')
  await page.keyboard.press(`${MOD}+ArrowDown`)
  await expect(title(page)).toContainText('ZZ250')
  await closeAll(page)
})

test('Cmd+Down past the last row loaded reads the next ones', async () => {
  await openCategories(page, [])
  await expect(rows(page)).toHaveCount(100)
  const last = rows(page).last()
  const code = (await last.locator('td').first().innerText()).trim()
  await last.locator('td').first().locator('span').first().click()
  await expect(title(page)).toContainText(code)
  await page.keyboard.press(`${MOD}+ArrowDown`)
  await expect(title(page)).not.toContainText(code)
  // The next chunk at least (the cursor scrolled near the end may read the one after).
  await expect.poll(() => rows(page).count()).toBeGreaterThanOrEqual(200)
  // The row after it, as the list orders them (by code).
  const next = (await rows(page).nth(100).locator('td').first().innerText()).trim()
  await expect(title(page)).toContainText(next)
  await closeAll(page)
  await expect(grid(page).locator('tr:has(td[data-active])')).toContainText(next)
})

test('a record opened from another one does not step', async () => {
  // Posted: each has its number in its title.
  const posted = encodeURIComponent(
    JSON.stringify([{ field: 'status', op: 'equals', value: 'POSTED' }])
  )
  await openLink(app, page, `/r/postedSalesInvoice?filter=${posted}`)
  await expect(page.locator('h1').first()).toHaveText('Posted sales invoices')
  test.skip((await rows(page).count()) < 2, 'needs two posted invoices')
  await rows(page).first().locator('td').first().locator('span').first().click()
  const invoice = await title(page).innerText()
  // Its customer, opened over it: a second record, not one of the list's.
  await modals(page).last().locator('[data-field="customerId"]').getByRole('button').first().click()
  await expect(modals(page)).toHaveCount(2)
  const customer = await title(page).innerText()
  await page.keyboard.press(`${MOD}+ArrowDown`)
  await page.waitForTimeout(300)
  await expect(title(page)).toHaveText(customer)
  await expect(modals(page)).toHaveCount(2)
  // Back on the invoice, the list's own record: it steps.
  await page.keyboard.press('Escape')
  await expect(modals(page)).toHaveCount(1)
  await expect(title(page)).toHaveText(invoice)
  await page.keyboard.press(`${MOD}+ArrowDown`)
  await expect(title(page)).not.toHaveText(invoice)
  await closeAll(page)
})

test('a step saves the change left in the record first', async () => {
  test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')
  const stored = (): Promise<{ id: number; version: number; description: string }> =>
    page.evaluate(async () => {
      const r = await window.stempy.api.request({
        method: 'QUERY',
        path: '/masterdata/product-categories',
        body: { where: { field: 'code', op: 'equals', value: 'ZZ205' } }
      })
      return (r.body as { data: { id: number; version: number; description: string }[] }).data[0]
    })
  /** The sample as it was (also before: a run that failed half way may have left it edited). */
  const restore = async (): Promise<void> => {
    const row = await stored()
    if (row.description === 'Sample category 205') return
    await page.evaluate(
      async (r) =>
        window.stempy.api.request({
          method: 'PATCH',
          path: `/masterdata/product-categories/${r.id}`,
          body: { version: r.version, description: 'Sample category 205' }
        }),
      row
    )
    expect((await stored()).description).toBe('Sample category 205')
  }
  await restore()
  try {
    await openCategories(page, [{ field: 'code', op: 'startsWith', value: 'ZZ2' }])
    await rows(page).nth(5).locator('td').first().locator('span').first().click()
    await expect(title(page)).toContainText('ZZ205')
    const description = modals(page).last().locator('[data-field="description"] input')
    await description.fill('Sample category 205 (edited)')
    // Still in the field, not saved yet: the step saves it, then moves.
    await page.keyboard.press(`${MOD}+ArrowDown`)
    await expect(title(page)).toContainText('ZZ206')
    expect((await stored()).description).toBe('Sample category 205 (edited)')
    await closeAll(page)
  } finally {
    await restore()
  }
})
