import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, grid, launch, MOD, needsServer } from './app'

/**
 * The user's date format (Display): dates shown and typed in it. Changes the test
 * user's display preference (put back after) and the session's work date, no data.
 * Needs the dev data: posted invoices.
 */
needsServer()

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launch())
})
test.afterAll(async () => {
  // Back to the language's format, for the other tests.
  if (page) await pickFormat(page, 0).catch(() => {})
  await app?.close()
})

async function runCommand(p: Page, label: string): Promise<void> {
  await p.keyboard.press(`${MOD}+k`)
  await p.keyboard.insertText(label)
  await p.keyboard.press('Enter')
}

/** 0 the language's, 1 YYYY-MM-DD, 2 DD/MM/YYYY, 3 MM/DD/YYYY. */
async function pickFormat(p: Page, index: number): Promise<void> {
  await p.keyboard.press('Escape')
  await runCommand(p, 'Display')
  const dialog = p.getByRole('dialog', { name: 'Display' })
  await dialog.getByRole('combobox', { name: 'Date format' }).click()
  await dialog.getByRole('option').nth(index).click()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
}

test('a list shows its dates in the format picked', async () => {
  await goTo(page, 'Sales invoices')
  const cells = grid(page).locator('tbody td')
  await expect(cells.filter({ hasText: /^[A-Z][a-z]{2}\.? \d{1,2}, \d{4}$/ }).first()).toBeVisible()
  await pickFormat(page, 2)
  await expect(cells.filter({ hasText: /^\d{2}\/\d{2}\/\d{4}$/ }).first()).toBeVisible()
  await expect(cells.filter({ hasText: /^[A-Z][a-z]{2}\.? \d{1,2}, \d{4}$/ })).toHaveCount(0)
})

test('a date is typed in that order, and words still work', async () => {
  await runCommand(page, 'Work date')
  const dialog = page.getByRole('dialog', { name: 'Work date' })
  const input = dialog.getByLabel('Work date')
  await input.fill('15/01/2026')
  await input.press('Tab')
  await expect(input).toHaveValue('15/01/2026')
  await dialog.getByRole('button', { name: 'OK' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText(/^Work date: 15\/01\/2026$/)).toBeVisible()

  // Alt+Down opens the calendar; Escape closes it, not the dialog.
  await page.getByText(/^Work date:/).click()
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Work date').press('Alt+ArrowDown')
  await expect(page.locator('.mantine-DatePicker-day').first()).toBeVisible()
  await dialog.getByLabel('Work date').press('Escape')
  await expect(page.locator('.mantine-DatePicker-day')).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Back to today' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText(/^Work date:/)).toHaveCount(0)
})

test('the calendar is walked from the field, and t is the work date', async () => {
  await pickFormat(page, 1)
  // A work date: `t` in a date field is that day (NAV's), in the work date dialog today.
  await runCommand(page, 'Work date')
  const dialog = page.getByRole('dialog', { name: 'Work date' })
  const input = dialog.getByLabel('Work date')
  await input.fill('2026-01-15')
  // Alt+Down from that day, a day on and a week back, Enter: 2026-01-09.
  await input.press('Alt+ArrowDown')
  await expect(page.locator('.mantine-DatePicker-day').first()).toBeVisible()
  // A Canadian week: Sunday first.
  await expect(page.locator('.mantine-DatePicker-weekday').first()).toHaveText('Su')
  await input.press('ArrowRight')
  await input.press('ArrowUp')
  await input.press('Enter')
  await expect(page.locator('.mantine-DatePicker-day')).toHaveCount(0)
  // Enter took the day, not the form.
  await expect(dialog).toBeVisible()
  await expect(input).toHaveValue('2026-01-09')
  // Page Down a month on, Escape: the calendar closes, the date stays.
  await input.press('Alt+ArrowDown')
  await input.press('PageDown')
  await input.press('Escape')
  await expect(input).toHaveValue('2026-01-09')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'OK' }).click()
  await expect(dialog).toHaveCount(0)

  await goTo(page, 'Trial balance')
  const from = page.getByLabel('From', { exact: true })
  await from.fill('t')
  await from.press('Tab')
  await expect(from).toHaveValue('2026-01-09')
  await from.fill('t+1d')
  await from.press('Tab')
  await expect(from).toHaveValue('2026-01-10')

  await page.getByText(/^Work date:/).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Back to today' }).click()
  await expect(page.getByText(/^Work date:/)).toHaveCount(0)
})
