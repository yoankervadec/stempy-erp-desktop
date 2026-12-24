import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { grid, launch, needsServer, openLink } from './app'

/**
 * Rows selected in a list: an action on all of them (approving price changes the
 * server does not have, so every one is refused and nothing changes) and printing
 * posted invoices as one PDF. Read-only. Needs two posted invoices and the server's
 * PDF service.
 */
needsServer()

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launch())
  await listMissingPriceChanges()
})
test.afterAll(async () => {
  await app?.close()
})

const rows = (p: Page): ReturnType<Page['locator']> => grid(p).locator('tbody tr')

/**
 * The price changes list answered with two rows the server does not have. Only the
 * list is made up: the action goes to the server, which refuses both ids. Were this
 * not in place, the list would hold no such rows and the test would stop there.
 */
async function listMissingPriceChanges(): Promise<void> {
  await app.evaluate(() => {
    const real = globalThis.fetch
    globalThis.fetch = async (...args) => {
      const path = new URL(String(args[0])).pathname
      if (args[1]?.method !== 'QUERY' || path !== '/pricing/price-changes') return real(...args)
      const data = [1, 2].map((n) => ({
        id: 999_999_900 + n,
        version: 1,
        changeNo: `PC-MISSING-${n}`,
        status: 'DRAFT',
        effectiveDate: '2099-12-31',
        description: null
      }))
      return new Response(
        JSON.stringify({ data, page: { limit: 100, offset: 0, hasMore: false } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }
  })
}

/** Opens a list as a link would, and selects its first two rows. */
async function selectTwo(p: Page, route: string, title: string, first: RegExp): Promise<void> {
  await openLink(app, p, route)
  await expect(p.locator('h1').first()).toHaveText(title)
  await expect(rows(p).nth(0)).toContainText(first)
  await expect(rows(p).nth(1)).toBeVisible()
  // The second column: the first one's text opens the row.
  await rows(p).nth(0).locator('td').nth(1).click()
  await rows(p)
    .nth(1)
    .locator('td')
    .nth(1)
    .click({ modifiers: ['Shift'] })
}

const selectTwoMissing = (p: Page): Promise<void> =>
  selectTwo(p, '/r/priceChange', 'Price changes', /PC-MISSING-1/)
const selectTwoPosted = (p: Page): Promise<void> =>
  selectTwo(p, '/r/postedSalesInvoice', 'Posted sales invoices', /(INV|CN)-\d+/)

test('without a selection, the bulk actions say to select rows', async () => {
  await selectTwoMissing(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Print selected...' })).toBeDisabled()
})

test('an action on selected rows asks first, then reports each refusal', async () => {
  await selectTwoMissing(page)
  await page.getByRole('button', { name: 'Approve (2)' }).click()
  const dialog = page.getByRole('dialog', { name: 'Approve' })
  await expect(dialog).toContainText('Approve these 2 price changes?')
  await dialog.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(dialog).toContainText('0 done, 2 refused')
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await expect(dialog.getByRole('listitem').first()).toContainText('PC-MISSING-1')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
})

test('selected rows print as one PDF in the preview window', async () => {
  await selectTwoPosted(page)
  await page.getByRole('button', { name: 'Print selected...' }).click()
  const dialog = page.getByRole('dialog', { name: 'Print' })
  await expect(dialog).toContainText('2 documents in one PDF')
  const opened = app.waitForEvent('window')
  await dialog.getByRole('button', { name: 'Preview' }).click()
  const window = await opened
  await window.waitForLoadState()
  expect(window.url()).toMatch(/^file:.*\.pdf$/)
  await window.close()
  await expect(dialog).toHaveCount(0)
})
