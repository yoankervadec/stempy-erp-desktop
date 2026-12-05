import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { launch, MOD, needsServer } from './app'

/**
 * Document numbering ("numberSeries" in /meta.screens, CLIENT_UPDATES
 * 2026-12-05). Needs the customers' series CA, used (customers numbered), and
 * numbering.series.manage (the dev U1). Series are never deleted and counters
 * never go down, so nothing here makes or moves one: a taken code and a lower
 * number are refused by the server. With STEMPY_E2E_WRITE=1 it also sets CA's
 * description and clears it, and sets its counter to the number it already has
 * (no change, one history entry).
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

const card = (p: Page): Locator => p.locator('[data-series]').first()
const field = (p: Page, name: string): Locator => card(p).locator(`[data-field="${name}"]`)

async function openSeries(p: Page, code: string): Promise<void> {
  await openLink(p, '/s/numberSeries')
  await p.getByRole('tab', { name: 'Number series', exact: true }).click()
  await p.locator(`[data-series-row="${code}"]`).click()
  await expect(card(p)).toBeVisible()
}

/** The CA counter's next number, as the counters tab shows it ("4"). */
async function nextNumber(p: Page): Promise<string> {
  await card(p).getByRole('tab', { name: 'Counters' }).click()
  const row = card(p).locator('[data-counters] tbody tr').first()
  await expect(row).toContainText(/CA\d{6}/)
  const cells = await row.locator('td').allInnerTexts()
  // Last number, next number, next as printed, updated at.
  return cells[1].replace(/\D/g, '')
}

test('lists the series with their document types named, and the types this server numbers', async () => {
  await openLink(page, '/s/numberSeries')
  await expect(page.locator('h1').first()).toHaveText('Number series')
  const ca = page.locator('[data-series-row="CA"]')
  await expect(ca).toContainText('Customers')
  await expect(ca).toContainText('CA{SEQ:6}')
  await page.getByRole('tab', { name: 'Document types' }).click()
  const invoices = page.locator('[data-document-type="sales.invoice"]')
  await expect(invoices).toContainText('Sales invoices')
  await expect(invoices).toContainText('INV-{SEQ:6}')
  await page.getByRole('tab', { name: 'Number series', exact: true }).click()
})

test('a used series keeps its pattern, and says why; its counter shows the next number', async () => {
  await openSeries(page, 'CA')
  await expect(field(page, 'pattern').locator('input')).toHaveAttribute('readonly', '')
  await expect(field(page, 'mode').locator('input')).toHaveAttribute('readonly', '')
  await expect(field(page, 'description').locator('input')).not.toHaveAttribute('readonly')
  await expect(card(page).locator('[data-frozen]')).toContainText("can't change")
  expect(Number(await nextNumber(page))).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await expect(card(page)).toBeHidden()
})

test('a lower next number is refused, and nothing moves', async () => {
  await openSeries(page, 'CA')
  const before = await nextNumber(page)
  await card(page).locator('[data-counters] tbody tr').first().click()
  const dialog = page.locator('[data-set-next]')
  await expect(dialog.locator('[data-field="nextNumber"] input')).toHaveValue(before)
  await dialog.locator('[data-field="nextNumber"] input').fill('1')
  await dialog.getByRole('button', { name: 'Set the next number' }).click()
  await expect(dialog.locator('.mantine-Alert-root')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  expect(await nextNumber(page)).toBe(before)
  await page.keyboard.press('Escape')
  await expect(card(page)).toBeHidden()
})

test('a new series with a taken code is refused under the field', async () => {
  await openLink(page, '/s/numberSeries')
  await page.getByRole('tab', { name: 'Number series', exact: true }).click()
  await page.keyboard.press(`${MOD}+n`)
  await expect(card(page)).toHaveAttribute('data-series', 'new')
  await field(page, 'documentType').locator('input').first().click()
  await page.getByRole('option', { name: 'Customers', exact: true }).click()
  // The type's own pattern and numbering fill the empty fields, not its code.
  await expect(field(page, 'pattern').locator('input')).toHaveValue('CA{SEQ:6}')
  await expect(field(page, 'code').locator('input')).toHaveValue('')
  await field(page, 'code').locator('input').fill('CA')
  await card(page).getByRole('button', { name: 'Save' }).click()
  await expect(field(page, 'code').locator('.mantine-InputWrapper-error')).toBeVisible()
  await card(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(card(page)).toBeHidden()
})

test.describe('writes', () => {
  test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')

  test('a change saves by itself and shows in the history', async () => {
    await openSeries(page, 'CA')
    const description = field(page, 'description').locator('input')
    const was = await description.inputValue()
    await description.fill('Set by e2e')
    await description.press('Tab')
    await expect(page.locator('[role="status"][data-state="saved"]').last()).toBeVisible()
    await card(page).getByRole('tab', { name: 'History', exact: true }).click()
    await expect(card(page)).toContainText('Set by e2e')
    await card(page).getByRole('tab', { name: 'Details' }).click()
    await field(page, 'description').locator('input').fill(was)
    await field(page, 'description').locator('input').press('Tab')
    await expect(page.locator('[role="status"][data-state="saved"]').last()).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(card(page)).toBeHidden()
  })

  test('the next number set to what it is already changes nothing', async () => {
    await openSeries(page, 'CA')
    const before = await nextNumber(page)
    await card(page).locator('[data-counters] tbody tr').first().click()
    const dialog = page.locator('[data-set-next]')
    await dialog.getByRole('button', { name: 'Set the next number' }).click()
    await expect(dialog).toBeHidden()
    expect(await nextNumber(page)).toBe(before)
    await page.keyboard.press('Escape')
    await expect(card(page)).toBeHidden()
  })
})
