import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { goTo, grid, launch, needsServer } from './app'

/**
 * Infinite scroll on a list (docs/STYLE.md): 100 rows at a time, the next 100 as the
 * grid's own box is scrolled near its end; the window itself never scrolls, the
 * column headers stay in view, a selection holds as rows come in.
 *
 * Needs SAMPLE rows: product categories ZZ001 to ZZ250 ("Sample category nnn"), kept
 * on the dev data. With STEMPY_E2E_WRITE=1 the test adds the ones missing first;
 * without it, it skips when they are not all there.
 */
needsServer()

const PATH = '/masterdata/product-categories'
const SAMPLES = 250

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launch())
})
test.afterAll(async () => {
  await app?.close()
})

/** The sample codes already stored, read a page of 100 at a time. */
async function storedSamples(p: Page): Promise<string[]> {
  return p.evaluate(async (path) => {
    const codes: string[] = []
    for (let offset = 0; ; offset += 100) {
      const r = await window.stempy.api.request({
        method: 'QUERY',
        path,
        body: {
          where: { field: 'code', op: 'startsWith', value: 'ZZ' },
          page: { limit: 100, offset }
        }
      })
      if (r.status !== 200) throw new Error(`${path}: ${r.status} ${JSON.stringify(r.body)}`)
      const body = r.body as { data: { code: string }[]; page: { hasMore: boolean } }
      codes.push(...body.data.map((c) => c.code))
      if (!body.page.hasMore) return codes
    }
  }, PATH)
}

/** Adds the sample categories not stored yet. */
async function addSamples(p: Page, have: string[]): Promise<void> {
  const missing = Array.from({ length: SAMPLES }, (_, i) => String(i + 1).padStart(3, '0')).filter(
    (n) => !have.includes(`ZZ${n}`)
  )
  await p.evaluate(
    async ({ path, missing }) => {
      for (const n of missing) {
        const r = await window.stempy.api.request({
          method: 'POST',
          path,
          body: { code: `ZZ${n}`, description: `Sample category ${n}`, isEnabled: true }
        })
        if (r.status !== 201 && r.status !== 200) throw new Error(`ZZ${n}: ${r.status}`)
      }
    },
    { path: PATH, missing }
  )
}

const footer = (p: Page): Locator => p.getByText(/^Rows 1 to \d+/)
const viewport = (p: Page): Locator =>
  grid(p).locator('xpath=ancestor::*[contains(@class, "mantine-ScrollArea-viewport")][1]')

test('a long list loads 100 rows at a time as its own box scrolls', async () => {
  let have = await storedSamples(page)
  if (have.length < SAMPLES) {
    test.skip(
      process.env.STEMPY_E2E_WRITE !== '1',
      'needs the sample product categories: set STEMPY_E2E_WRITE=1 once to add them'
    )
    await addSamples(page, have)
    have = await storedSamples(page)
  }
  expect(have.length).toBeGreaterThanOrEqual(SAMPLES)
  const total = await page.evaluate(async (path) => {
    const r = await window.stempy.api.request({ method: 'QUERY', path: `${path}/count`, body: {} })
    return (r.body as { count: number }).count
  }, PATH)

  await goTo(page, 'Product categories')
  const rows = grid(page).locator('tbody tr')
  await expect(footer(page)).toHaveText(new RegExp(`^Rows 1 to 100 of ${total}`))
  await expect(rows).toHaveCount(100)

  // Rows selected before more come in stay selected (Shift+click: from the cursor's row).
  await rows
    .nth(2)
    .locator('td')
    .nth(1)
    .click({ modifiers: ['Shift'] })
  await expect(footer(page)).toContainText('3 selected')

  // The wheel over the grid, near its end: the next 100.
  await grid(page).hover()
  for (let i = 0; i < 20 && (await rows.count()) < 200; i++) {
    await page.mouse.wheel(0, 2000)
    await page.waitForTimeout(100)
  }
  await expect(footer(page)).toHaveText(new RegExp(`^Rows 1 to 200 of ${total} - 3 selected`))

  // Ctrl+End: the cursor to the last row loaded, which is near the end: the rest.
  await rows.nth(150).locator('td').nth(1).click()
  await page.keyboard.press('Control+End')
  await expect(rows).toHaveCount(total)
  await expect(footer(page)).toHaveText(new RegExp(`^Rows 1 to ${total} of ${total}`))
  await expect(page.getByText('ZZ250', { exact: true })).toBeVisible()

  // Only the grid's box scrolled: the window did not, the headers are in view.
  expect(await viewport(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  const window = await page.evaluate(() => document.scrollingElement!.scrollTop)
  expect(window).toBe(0)
  const head = await grid(page).locator('thead').boundingBox()
  const box = await viewport(page).boundingBox()
  expect(Math.abs(head!.y - box!.y)).toBeLessThan(2)
  await expect(page.locator('h1', { hasText: 'Product categories' })).toBeInViewport()
})
