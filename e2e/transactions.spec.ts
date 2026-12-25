import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { call, findOne, signIn, type Json } from './api'
import { e2eUser, launch, needsServer, openLink } from './app'

/**
 * The till's transactions in the back office, read-only: a header, its payments and what
 * it links. Needs a completed and a voided one (`pos-sale.spec.ts` leaves both).
 */
needsServer()

let app: ElectronApplication
let page: Page
let token: string

test.beforeAll(async () => {
  token = await signIn(e2eUser().userNo, e2eUser().password)
  ;({ app, page } = await launch())
})
test.afterAll(async () => app?.close())

const box = (label: string): ReturnType<Page['locator']> =>
  page.locator('aside section').filter({ has: page.getByText(label, { exact: true }) })

test('a voided one shows its products and entries empty', async () => {
  const row = await findOne(token, '/pos/transactions', 'status', 'VOIDED')
  test.skip(!row, 'no voided transaction')
  await openLink(app, page, `/r/posTransaction/${String(row!.id)}`)
  await expect(page.locator('aside section')).not.toHaveCount(0)
  await expect(box('Products sold')).toContainText('No rows')
  await expect(box('Linked entries')).toContainText('No rows')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.keyboard.press('Escape')
})

test('a completed one shows its payments and the products sold', async () => {
  // The last one may be a return, which sold nothing.
  const sales = await call(token, 'QUERY', '/pos/transactions', {
    where: {
      and: [
        { field: 'status', op: 'equals', value: 'COMPLETED' },
        { field: 'total', op: 'greaterThan', value: '0' }
      ]
    },
    page: { limit: 1 }
  })
  const row = (sales.data as Json[])[0]
  test.skip(!row, 'no completed sale')
  await openLink(app, page, `/r/posTransaction/${String(row.id)}`)
  await expect(page.locator('[data-collection="payments"] tbody tr').first()).toBeVisible()
  await expect(box('Products sold').locator('tr').first()).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
