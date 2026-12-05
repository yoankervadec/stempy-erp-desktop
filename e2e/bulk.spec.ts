import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { grid, launch, MOD, needsServer } from './app'

/**
 * Rows selected in a list: an action on all of them (posting invoices that are
 * already posted, so every one is refused and nothing changes) and printing them
 * as one PDF. Read-only. Needs two posted invoices and the server's PDF service.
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

const rows = (p: Page): ReturnType<Page['locator']> => grid(p).locator('tbody tr')

/** The posted invoices, as a link would open them, with the first two rows selected. */
async function selectTwoPosted(p: Page): Promise<void> {
  const company = await p.evaluate(async () => {
    const info = await window.stempy.session.get()
    return info?.companies.find((c) => c.id === info.companyId)?.code
  })
  const filter = encodeURIComponent(
    JSON.stringify([{ field: 'status', op: 'equals', value: 'POSTED' }])
  )
  await app.evaluate(
    async ({ clipboard }, link) => clipboard.writeText(link),
    `stempy://${company}/r/salesInvoice?filter=${filter}`
  )
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await p.keyboard.press(`${MOD}+v`)
  await expect(p.locator('h1').first()).toHaveText(/Sales invoices/)
  await expect(rows(p).nth(1)).toBeVisible()
  // The second column: the first one's text opens the row.
  await rows(p).nth(0).locator('td').nth(1).click()
  await rows(p)
    .nth(1)
    .locator('td')
    .nth(1)
    .click({ modifiers: ['Shift'] })
}

test('without a selection, the bulk actions say to select rows', async () => {
  await selectTwoPosted(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Print selected...' })).toBeDisabled()
})

test('an action on selected rows asks first, then reports each refusal', async () => {
  await selectTwoPosted(page)
  await page.getByRole('button', { name: 'Post (2)' }).click()
  const dialog = page.getByRole('dialog', { name: 'Post' })
  await expect(dialog).toContainText('Post these 2 documents?')
  await dialog.getByRole('button', { name: 'Post', exact: true }).click()
  await expect(dialog).toContainText('0 done, 2 refused')
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await expect(dialog.getByRole('listitem').first()).toContainText(/INV-\d+/)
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
