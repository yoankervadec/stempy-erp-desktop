import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { grid, launch, MOD, needsServer } from './app'

/**
 * The Role Center (GET /home) and FactBoxes (layout.factboxes), CLIENT_UPDATES
 * 2026-12-05. Read-only: a cue opens the list it counts, a cue unticked and
 * ticked again (the user's preference ends as it was), a customer shows its
 * sales figures and latest invoices beside it, and F5 asks for them again with
 * the record. Needs the dev data: open GL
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
  await openLink(page, `/r/postedSalesInvoice?filter=${filter}`)
  await expect(page.locator('h1').first()).toHaveText('Posted sales invoices')
  // The customer column of the first posted invoice: its link opens the customer.
  await rows(page).first().locator('td').first().locator('span').first().click()
  const invoice = page.locator('section.mantine-Modal-content').last()
  await invoice.locator('[data-field="customerId"]').getByRole('button').first().click()
  const customer = page.locator('section.mantine-Modal-content').last()
  await expect(customer.locator('aside')).toContainText('Sales this year')
  await expect(customer.locator('aside')).toContainText('Latest invoices')
  await expect(customer.locator('aside table tr').first()).toBeVisible()
  await customer.getByRole('button', { name: 'See all' }).click()
  await expect(page.locator('h1').first()).toHaveText('Posted sales invoices')
})

/**
 * The requests the main process logged since that time (each line starts with its own).
 * Both files are read: main.log may become main.old.log at any line (src/main/log.ts).
 */
async function loggedRequests(since: string): Promise<string[]> {
  const dir = await app.evaluate(({ app }) => app.getPath('logs'))
  return ['main.old.log', 'main.log']
    .map((name) => join(dir, name))
    .filter((file) => existsSync(file))
    .flatMap((file) => readFileSync(file, 'utf8').split('\n'))
    .filter((l) => l.includes('[http]') && l.slice(0, since.length) >= since)
}

test('F5 on a record reads it again with its FactBoxes', async () => {
  // What an earlier test left open.
  const open = page.locator('section.mantine-Modal-content')
  for (let i = 0; i < 4 && (await open.count()) > 0; i++) await page.keyboard.press('Escape')
  await expect(open).toHaveCount(0)
  const filter = encodeURIComponent(
    JSON.stringify([{ field: 'status', op: 'equals', value: 'POSTED' }])
  )
  await openLink(page, `/r/postedSalesInvoice?filter=${filter}`)
  await expect(page.locator('h1').first()).toHaveText('Posted sales invoices')
  await rows(page).first().locator('td').first().locator('span').first().click()
  const invoice = page.locator('section.mantine-Modal-content').last()
  await invoice.locator('[data-field="customerId"]').getByRole('button').first().click()
  const customer = page.locator('section.mantine-Modal-content').last()
  await expect(customer.locator('aside table tr').first()).toBeVisible()
  // Its own loads done, so what follows F5 is F5's.
  await page.waitForTimeout(500)
  const before = new Date().toISOString()

  await page.keyboard.press('F5')
  await expect
    .poll(async () => {
      const lines = await loggedRequests(before)
      return {
        record: lines.some((l) => /GET \/masterdata\/customers\/\d+ 200/.test(l)),
        sales: lines.some((l) => /GET \/sales\/reports\/customer-statistics 200/.test(l)),
        latest: lines.some((l) => /QUERY \/sales\/posted-invoices 200/.test(l))
      }
    })
    .toEqual({ record: true, sales: true, latest: true })
  // F5 is the front record's: neither the invoice behind it nor the list is read again.
  const lines = await loggedRequests(before)
  expect(lines.some((l) => /GET \/sales\/posted-invoices\/\d+ /.test(l))).toBe(false)
  expect(lines.some((l) => /QUERY \/sales\/posted-invoices\/count /.test(l))).toBe(false)
  await expect(customer.locator('aside table tr').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
})
