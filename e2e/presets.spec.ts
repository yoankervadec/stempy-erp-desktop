import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, launch, needsServer } from './app'

/**
 * A report's saved parameters: saved, picked back, run, deleted. They are the
 * user's preferences (on the server); the test removes its own, even on failure.
 */
needsServer()

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launch())
})
test.afterAll(async () => {
  // Presets this test left (a failed run): only those, through the preferences API.
  await page
    ?.evaluate(async () => {
      const name = 'reportPresets.glTrialBalance@1'
      const key = `/auth/me/preferences/${encodeURIComponent(name)}`
      const r = await window.stempy.api.request({ method: 'GET', path: '/auth/me/preferences' })
      if (r.status !== 200) return
      const items = (r.body as { items: { key: string; value: unknown }[] }).items ?? []
      const presets = (
        items.find((i) => i.key === name)?.value as { presets?: { name: string }[] } | undefined
      )?.presets
      if (!presets) return
      const kept = presets.filter((p) => !p.name.startsWith('e2e Q1 '))
      if (kept.length === presets.length) return
      await window.stempy.api.request(
        kept.length === 0
          ? { method: 'DELETE', path: key }
          : { method: 'PUT', path: key, body: { value: { presets: kept } } }
      )
    })
    .catch(() => {})
  await app?.close()
})

const NAME = `e2e Q1 ${Date.now()}`

test('parameters are saved under a name, picked back, and deleted', async () => {
  await goTo(page, 'Trial balance')
  const from = page.getByLabel('From', { exact: true })
  const to = page.getByLabel('To', { exact: true })
  await from.fill('2026-01-01')
  await to.fill('2026-03-31')

  await page.getByRole('button', { name: 'Save as...' }).click()
  const naming = page.getByRole('dialog', { name: 'Saved parameters' })
  await naming.getByLabel('Name of the parameters').fill(NAME)
  await naming.getByRole('button', { name: 'OK' }).click()
  const picker = page.getByRole('combobox', { name: 'Saved parameters' })
  await expect(picker).toHaveValue(NAME)

  // Changed: marked, and picking the preset again puts its values back.
  await to.fill('2026-12-31')
  await expect(page.getByText('(modified)')).toBeVisible()
  await picker.click()
  await page.getByRole('option', { name: NAME }).click()
  await expect(to).toHaveValue('2026-03-31')
  await expect(page.getByText('(modified)')).toHaveCount(0)

  // Run: the screen shows the run, the preset still picked.
  await page.getByRole('button', { name: 'Run', exact: true }).first().click()
  await expect(picker).toHaveValue(NAME)

  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Delete these parameters?' })
    .getByRole('button', { name: 'Delete' })
    .click()
  await expect(picker).toHaveValue('')
  await picker.click()
  await expect(page.getByRole('option', { name: NAME })).toHaveCount(0)
  await page.keyboard.press('Escape')
})
