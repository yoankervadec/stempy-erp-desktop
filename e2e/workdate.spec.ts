import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, launch, MOD, needsServer } from './app'

/**
 * The session's work date (PATCH /auth/me { workDate }): shown in the header
 * while set, the start of "default": "workDate" report parameters, and gone
 * after "Back to today". It changes only this test's session, no data.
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

const WORK_DATE = '2026-01-15'

async function openWorkDate(p: Page): Promise<void> {
  await p.keyboard.press(`${MOD}+k`)
  await p.keyboard.insertText('Work date')
  await p.keyboard.press('Enter')
  await expect(p.getByRole('dialog', { name: 'Work date' })).toBeVisible()
}

test('a work date is shown in the header and starts a report\'s "to"', async () => {
  await goTo(page, 'Customers')
  await expect(page.getByText(/^Work date:/)).toHaveCount(0)

  await openWorkDate(page)
  await page.getByRole('dialog').getByLabel('Work date').fill(WORK_DATE)
  await page.getByRole('dialog').getByRole('button', { name: 'OK' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText(/^Work date: Jan\.? 15, 2026$/)).toBeVisible()

  // A pasted link without parameters: the command bar may offer a recent run, whose
  // own "to" is kept.
  const company = await page.evaluate(async () => {
    const info = await window.stempy.session.get()
    return info?.companies.find((c) => c.id === info.companyId)?.code
  })
  await app.evaluate(
    async ({ clipboard }, link) => clipboard.writeText(link),
    `stempy://${company}/reports/glTrialBalance`
  )
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press(`${MOD}+v`)
  await expect(page.locator('h1').first()).toHaveText(/Trial balance/)
  await expect(page.getByLabel('To', { exact: true })).toHaveValue(WORK_DATE)
})

test('"Back to today" ends it', async () => {
  await page.getByText(/^Work date:/).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Back to today' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText(/^Work date:/)).toHaveCount(0)
})

test("the time zone dialog offers the company's zone and the IANA regions", async () => {
  await page.keyboard.press(`${MOD}+k`)
  await page.keyboard.insertText('Time zone')
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Time zone' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText(/In effect: [A-Za-z_]+\/[A-Za-z_]+/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
})
