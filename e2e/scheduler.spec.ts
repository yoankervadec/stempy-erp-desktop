import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { launch, MOD, needsServer } from './app'

/**
 * The scheduler's screen ("schedule" in /meta.screens, CLIENT_UPDATES
 * 2026-12-05). Needs the server's own install-wide schedules and a user with
 * scheduler.system.manage (the dev U1). The list and the preview only read; the
 * rest writes, only with STEMPY_E2E_WRITE=1: a schedule's description set and
 * cleared again, a run of "Purge dead sessions" (housekeeping), a schedule
 * created and deleted again.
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

const card = (p: Page): Locator => p.locator('[data-schedule]').first()
const field = (p: Page, name: string): Locator => card(p).locator(`[data-field="${name}"]`)

async function pick(p: Page, name: string, option: string): Promise<void> {
  await field(p, name).locator('input').first().click()
  await p.getByRole('option', { name: option, exact: true }).click()
}

async function openSchedule(p: Page, name: string): Promise<void> {
  await openLink(p, '/s/schedule')
  await p.getByRole('tab', { name: 'Schedules', exact: true }).click()
  await p.locator('[data-schedules] tbody tr', { hasText: name }).first().click()
  await expect(card(p)).toBeVisible()
}

test('lists the schedules with their jobs named, and the jobs this server has', async () => {
  await openLink(page, '/s/schedule')
  await expect(page.locator('h1').first()).toHaveText('Scheduled jobs')
  const row = page.locator('[data-schedules] tbody tr', { hasText: 'Prune audit log' })
  await expect(row).toContainText('Delete old audit entries')
  await expect(row).toContainText('0 4 * * *')
  await page.getByRole('tab', { name: 'Available jobs' }).click()
  await expect(page.locator('[data-job="audit.prune"]')).toContainText('Delete old audit entries')
  await expect(page.locator('[data-job="audit.prune"]')).toContainText('Whole installation only')
})

test('a cron expression previews its next runs, and a wrong one says why', async () => {
  await openSchedule(page, 'Prune audit log')
  const next = card(page).locator('[data-next-runs]')
  await expect(next.locator('p')).toHaveCount(7) // the heading, 5 times, the zone
  await expect(next).toContainText('America/Toronto')
  const cron = field(page, 'cronExpression').locator('input')
  await cron.fill('0 99 * * *')
  // The preview's answer, before anything is saved.
  await expect(field(page, 'cronExpression')).toContainText('hour')
  await cron.fill('0 4 * * *')
  await expect(field(page, 'cronExpression')).not.toContainText('hour')
  await page.screenshot({ path: 'test-results/scheduler-card.png' })
  await page.keyboard.press('Escape')
  await expect(card(page)).toBeHidden()
})

test.describe('writes', () => {
  test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')

  test('a change saves by itself and shows in the history', async () => {
    await openSchedule(page, 'Prune audit log')
    const description = field(page, 'description').locator('input')
    await description.fill('Set by e2e')
    await description.press('Tab')
    await expect(page.locator('[role="status"][data-state="saved"]').last()).toBeVisible()
    await page.getByRole('tab', { name: 'History', exact: true }).click()
    await expect(card(page)).toContainText('Set by e2e')
    await page.getByRole('tab', { name: 'Details' }).click()
    await field(page, 'description').locator('input').fill('')
    await field(page, 'description').locator('input').press('Tab')
    await expect(page.locator('[role="status"][data-state="saved"]').last()).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(card(page)).toBeHidden()
  })

  test('Run now asks first, then follows the run to its end', async () => {
    await openSchedule(page, 'Purge dead sessions')
    await card(page).getByRole('button', { name: 'Run now' }).click()
    await expect(page.getByText('Run this schedule now? It will act as you.')).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: 'Run now' }).last().click()
    const run = page.locator('[data-run-dialog]')
    await expect(run).toBeVisible()
    await expect(run.locator('[aria-label="Status"]')).toHaveValue('Succeeded', { timeout: 20_000 })
    await expect(run).toContainText('session(s) deleted')
    await expect(run.locator('[aria-label="Started by"]')).toHaveValue('Run by hand')
    await expect(run.locator('[aria-label="Requested by"]')).toHaveValue('U1')
    // One Escape a modal: the run, then the schedule.
    await page.keyboard.press('Escape')
    await expect(run).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(card(page)).toBeHidden()
  })

  test('a new schedule is created with Save, the server saying what is wrong first', async () => {
    const name = `e2e ${Date.now()}`
    await openLink(page, '/s/schedule')
    await page.getByRole('tab', { name: 'Schedules', exact: true }).click()
    await page.keyboard.press(`${MOD}+n`)
    await expect(card(page)).toHaveAttribute('data-schedule', 'new')
    // The job's own timing and name fill the empty fields.
    await pick(page, 'jobKey', 'Delete old idempotency keys')
    await expect(field(page, 'name').locator('input')).toHaveValue('Prune idempotency keys')
    await expect(field(page, 'cronExpression').locator('input')).toHaveValue('15 4 * * *')
    await pick(page, 'scope', 'Whole installation')
    await page.getByRole('button', { name: 'Save' }).click()
    // That name is taken: said under the field.
    await expect(field(page, 'name').locator('.mantine-InputWrapper-error')).toBeVisible()
    await field(page, 'name').locator('input').fill(name)
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(card(page)).not.toHaveAttribute('data-schedule', 'new')
    await expect(page.locator('[data-schedules] tbody tr', { hasText: name })).toHaveCount(1)
    // Switched to an interval: the cron field goes, and the server clears it (not sent).
    await pick(page, 'scheduleType', 'At a fixed interval')
    await expect(field(page, 'cronExpression')).toHaveCount(0)
    await field(page, 'interval').locator('input').fill('PT2H')
    await field(page, 'interval').locator('input').press('Tab')
    await expect(page.locator('[data-schedules] tbody tr', { hasText: name })).toContainText('PT2H')
    await expect(card(page).locator('[data-next-runs] p')).toHaveCount(7)
    await card(page).getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).last().click()
    await expect(card(page)).toBeHidden()
    await expect(page.locator('[data-schedules] tbody tr', { hasText: name })).toHaveCount(0)
  })
})
