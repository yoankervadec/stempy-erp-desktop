import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { grid, launch, MOD, needsServer } from './app'

/**
 * The scheduler as generic resources (CLIENT_UPDATES 2026-12-08): schedules on
 * the generic list and record, `visibleWhen` on the timing fields, the `preview`
 * custom tab, the `runNow` action. The install-wide schedules are the `schedule`
 * resource in the SYSTEM company (2026-12-10), so the user (the dev U1) must be
 * a member of it with scheduler.schedule.manage, and of a working company.
 * Reads only, except with STEMPY_E2E_WRITE=1: a run of "Purge dead sessions"
 * (housekeeping).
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

/** Opens a route in the SYSTEM company (install-wide schedules) or in a working one. */
async function openLink(p: Page, route: string, system = false): Promise<void> {
  const company = await p.evaluate(async (system) => {
    const info = await window.stempy.session.get()
    const current = info?.companies.find((c) => c.id === info.companyId)
    if (!system && current && !current.isSystem) return current.code
    return info?.companies.find((c) => !!c.isSystem === system)?.code
  }, system)
  expect(
    company,
    system ? 'U1 is not a member of the SYSTEM company' : 'no working company'
  ).toBeTruthy()
  await app.evaluate(
    async ({ clipboard }, link) => clipboard.writeText(link),
    `stempy://${company}${route}`
  )
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await p.keyboard.press(`${MOD}+v`)
}

/** The install-wide schedule of that name, open in its record. */
async function openSystemSchedule(p: Page, name: string): Promise<void> {
  const filter = encodeURIComponent(JSON.stringify([{ field: 'name', op: 'equals', value: name }]))
  await openLink(p, `/r/schedule?filter=${filter}`, true)
  await expect(p.locator('h1').first()).toHaveText(/Scheduled jobs/)
  // Its row, not the first one: the list before the filter stays until the new one is in.
  await grid(p)
    .locator('tbody tr', { hasText: name })
    .first()
    .locator('td')
    .first()
    .locator('span')
    .first()
    .click()
  await expect(field(p, 'name').locator('input')).toHaveValue(name)
}

test('the install-wide schedules are a generic list, their jobs named', async () => {
  await openLink(page, '/r/schedule', true)
  await expect(page.locator('h1').first()).toHaveText(/Scheduled jobs/)
  const row = grid(page).locator('tbody tr', { hasText: 'Prune audit log' })
  // The job by its name in the user's language, not its key.
  await expect(row).toContainText('Delete old audit entries')
})

test('a cron schedule shows its expression, not an interval', async () => {
  await openSystemSchedule(page, 'Prune audit log')
  await expect(field(page, 'cronExpression')).toBeVisible()
  await expect(field(page, 'interval')).toHaveCount(0)
  await page.keyboard.press('Escape')
})

test('the preview tab lists the next runs, in both time zones', async () => {
  await openSystemSchedule(page, 'Prune audit log')
  await modal(page).getByRole('tab', { name: 'Preview' }).click()
  const preview = modal(page).locator('[data-schedule-preview]')
  await expect(preview).toContainText('Next runs')
  await expect(preview).toContainText('America/Toronto')
  await expect(preview.locator('tbody tr')).toHaveCount(10)
  await page.keyboard.press('Escape')
})

test('switching a new schedule to an interval swaps the timing field', async () => {
  await openLink(page, '/r/schedule')
  await expect(page.locator('h1').first()).toHaveText(/Scheduled jobs/)
  await page.keyboard.press(`${MOD}+n`)
  await field(page, 'scheduleType').locator('input').first().click()
  await page.getByRole('option', { name: 'At a fixed interval', exact: true }).click()
  await expect(field(page, 'interval')).toBeVisible()
  await expect(field(page, 'cronExpression')).toHaveCount(0)
  // Escape in the changed field puts its value back first: no type, as the new
  // schedule opened, so no timing field either.
  await page.keyboard.press('Escape')
  await expect(field(page, 'scheduleType').locator('input').first()).toHaveValue('')
  await expect(field(page, 'interval')).toHaveCount(0)
  // Nothing was created (no name, no job): close and discard.
  await page.keyboard.press('Escape')
  const discard = page.getByRole('dialog', { name: 'Discard your changes?' })
  if (await discard.isVisible()) await discard.getByRole('button', { name: 'Discard' }).click()
})

test.describe('writes', () => {
  test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')

  test('Run now asks first, then the run shows in the run history', async () => {
    await openSystemSchedule(page, 'Purge dead sessions')
    await modal(page).getByRole('button', { name: 'Run now' }).click()
    await expect(page.getByText('Run Purge dead sessions now? It will act as you.')).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: 'Run now' }).last().click()
    const runs = modal(page).locator('[data-collection="runs"]')
    await expect(runs.locator('tbody tr').first()).toContainText('Run by hand', {
      timeout: 20_000
    })
    await page.keyboard.press('Escape')
  })
})
