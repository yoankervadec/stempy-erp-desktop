import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { grid, launch, MOD, needsServer } from './app'

/**
 * Number series as a generic resource (CLIENT_UPDATES 2026-12-08). Needs the
 * customers' series CA, used (customers numbered), and numbering.series.manage
 * (the dev U1). Series are never deleted and counters never go down, so this
 * only reads.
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

const modal = (p: Page): Locator => p.locator('section.mantine-Modal-content').last()
const field = (p: Page, name: string): Locator => modal(p).locator(`[data-field="${name}"]`)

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

test('the series are a generic list, their document types named', async () => {
  await openLink(page, '/r/numberSeries')
  await expect(page.locator('h1').first()).toHaveText(/Number series/)
  const ca = grid(page).locator('tbody tr', { hasText: 'CA{SEQ:6}' })
  await expect(ca).toContainText('Customers')
})

test('a used series keeps its pattern, and lists its counter', async () => {
  const filter = encodeURIComponent(JSON.stringify([{ field: 'code', op: 'equals', value: 'CA' }]))
  await openLink(page, `/r/numberSeries?filter=${filter}`)
  await grid(page).locator('tbody tr').first().locator('td').first().locator('span').first().click()
  await expect(field(page, 'pattern').locator('input')).toHaveAttribute('readonly', '')
  await expect(field(page, 'description').locator('input')).not.toHaveAttribute('readonly')
  const counters = modal(page).locator('[data-collection="counters"]')
  await expect(counters.locator('tbody tr')).not.toHaveCount(0)
  await expect(modal(page).getByRole('button', { name: 'Set the next number' })).toBeVisible()
  await page.keyboard.press('Escape')
})
