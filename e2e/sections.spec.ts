import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { grid, launch, MOD, needsServer } from './app'

/**
 * Field importance (CLIENT_UPDATES 2026-12-05): a collapsed section shows its
 * promoted fields in its heading, additional fields wait behind "Show more".
 * On a posted sales invoice, read-only; the sections are put back as they were.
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

const modal = (p: Page): ReturnType<Page['locator']> =>
  p.locator('section.mantine-Modal-content').last()

async function openPostedInvoice(p: Page): Promise<void> {
  const company = await p.evaluate(async () => {
    const info = await window.stempy.session.get()
    return info?.companies.find((c) => c.id === info.companyId)?.code
  })
  const filter = encodeURIComponent(
    JSON.stringify([{ field: 'status', op: 'equals', value: 'POSTED' }])
  )
  await app.evaluate(
    async ({ clipboard }, link) => clipboard.writeText(link),
    `stempy://${company}/r/postedSalesInvoice?filter=${filter}`
  )
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await p.keyboard.press(`${MOD}+v`)
  await expect(p.locator('h1').first()).toHaveText('Posted sales invoices')
  await grid(p).locator('tbody tr').first().locator('td').first().locator('span').first().click()
  await expect(modal(p)).toContainText('Bill to')
}

test('additional fields wait behind "Show more"', async () => {
  await openPostedInvoice(page)
  const billTo = modal(page).locator('[data-section="billTo"]')
  await expect(billTo.locator('[data-field="billToName"]')).toBeVisible()
  // The user may have left it showing more (remembered): start from less, put it back after.
  const showLess = billTo.getByRole('button', { name: 'Show less' })
  const wasMore = (await showLess.count()) > 0
  if (wasMore) await showLess.click()
  await expect(billTo.locator('[data-field="billToCity"]')).toHaveCount(0)
  await billTo.getByRole('button', { name: 'Show more' }).click()
  await expect(billTo.locator('[data-field="billToCity"]')).toBeVisible()
  if (!wasMore) {
    await billTo.getByRole('button', { name: 'Show less' }).click()
    await expect(billTo.locator('[data-field="billToCity"]')).toHaveCount(0)
  }
  await page.keyboard.press('Escape')
})

test('a collapsed section shows its promoted fields in its heading', async () => {
  await openPostedInvoice(page)
  const general = modal(page).locator('[data-section="general"]')
  const heading = general.getByRole('button', { name: /^General/ })
  await expect(heading).toHaveAttribute('aria-expanded', /true|false/)
  // A remembered state (someone collapsed it in the app): start expanded.
  if ((await heading.getAttribute('aria-expanded')) === 'false') await heading.click()
  await expect(heading).toHaveAttribute('aria-expanded', 'true')
  await heading.click()
  await expect(heading).toHaveAttribute('aria-expanded', 'false')
  await expect(general.locator('[data-field="invoiceNo"]')).toHaveCount(0)
  await expect(heading).toContainText('Posted')
  await expect(heading).toContainText(/(INV|CN)-\d+/)
  // Remembered: the next invoice opens with it collapsed.
  await page.keyboard.press('Escape')
  await openPostedInvoice(page)
  await expect(heading).toHaveAttribute('aria-expanded', 'false')
  await heading.click()
  await expect(general.locator('[data-field="invoiceNo"]')).toBeVisible()
  await page.keyboard.press('Escape')
})
