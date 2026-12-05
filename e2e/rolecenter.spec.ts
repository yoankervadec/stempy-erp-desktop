import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { grid, launch, MOD, needsServer } from './app'

/**
 * The Role Center (GET /home) and FactBoxes (layout.factboxes), CLIENT_UPDATES
 * 2026-12-05. Read-only: a cue opens the list it counts, a cue unticked and
 * ticked again (the user's preference ends as it was), a customer shows its
 * sales figures and latest invoices beside it. Needs the dev data: open GL
 * periods and a customer with posted invoices.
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

/** Opens a route of the current company as a pasted deep link would. */
async function openLink(p: Page, route: string): Promise<void> {
  const company = await p.evaluate(async () => {
    const info = await window.stempy.session.get()
    return info?.companies.find((c) => c.id === info.companyId)?.code
  })
  await app.evaluate(
    async ({ clipboard }, link) => clipboard.writeText(link),
    `stempy://${company}${route}`
  )
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await p.keyboard.press(`${MOD}+v`)
}

const cue = (p: Page, key: string): ReturnType<Page['locator']> => p.locator(`[data-cue="${key}"]`)
const rows = (p: Page): ReturnType<Page['locator']> => grid(p).locator('tbody tr')

test('a cue counts a list, and opens it filtered with the same total', async () => {
  await openLink(page, '/')
  await expect(page.locator('h1').first()).toHaveText(/Welcome/)
  const periods = cue(page, 'glOpenPeriods')
  await expect(periods).toContainText('Open periods')
  const count = Number((await periods.locator('p').first().innerText()).replace(/\D/g, ''))
  expect(count).toBeGreaterThan(0)
  await periods.click()
  await expect(page.locator('h1').first()).toHaveText(/periods/i)
  // Fewer than a page: every row counted is listed.
  if (count < 50) await expect(rows(page)).toHaveCount(count)
  // The list counts the same rows (QUERY {path}/count) beside its page.
  await expect(page.getByText(new RegExp(`^Rows 1 to \\d+ of ${count}`))).toBeVisible()
})

test('a KPI shows its figure in its currency', async () => {
  await openLink(page, '/')
  await expect(page.locator('[data-module="sales"]')).toContainText('Sales this month')
  await expect(page.locator('[data-module="sales"]')).toContainText('$')
})

test('a cue unticked in Customize home leaves the page, and comes back', async () => {
  await openLink(page, '/')
  await expect(cue(page, 'glOpenPeriods')).toBeVisible()
  await page.getByRole('button', { name: 'Customize home...' }).click()
  const dialog = page.getByRole('dialog', { name: 'Customize home' })
  const box = dialog.getByRole('checkbox', { name: 'Open periods' })
  await box.click()
  await expect(cue(page, 'glOpenPeriods')).toHaveCount(0)
  // Ticked again rather than reset: the user's other choices stay.
  await box.click()
  await expect(cue(page, 'glOpenPeriods')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).last().click()
  await expect(dialog).toHaveCount(0)
})

test('a customer shows its sales and latest invoices beside it', async () => {
  const filter = encodeURIComponent(
    JSON.stringify([{ field: 'status', op: 'equals', value: 'POSTED' }])
  )
  await openLink(page, `/r/salesInvoice?filter=${filter}`)
  await expect(page.locator('h1').first()).toHaveText(/Sales invoices/)
  // The customer column of the first posted invoice: its link opens the customer.
  await rows(page).first().locator('td').first().locator('span').first().click()
  const invoice = page.locator('section.mantine-Modal-content').last()
  await invoice.locator('[data-field="customerId"]').getByRole('button').first().click()
  const customer = page.locator('section.mantine-Modal-content').last()
  await expect(customer.locator('aside')).toContainText('Sales this year')
  await expect(customer.locator('aside')).toContainText('Latest invoices')
  await expect(customer.locator('aside table tr').first()).toBeVisible()
  await customer.getByRole('button', { name: 'See all' }).click()
  await expect(page.locator('h1').first()).toHaveText(/Sales invoices/)
})
