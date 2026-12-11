import { _electron as electron, expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, serverUrl } from './app'

/**
 * Choosing the server, from the sign-in form ("Change server"). Signs in to
 * nothing; leaves the app pointing at the build's server, as it found it. Needs
 * that server to answer.
 */

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  const up = await fetch(`${serverUrl()}/health/live`, { signal: AbortSignal.timeout(3000) })
    .then((r) => r.ok)
    .catch(() => false)
  test.skip(!up, `the server at ${serverUrl()} does not answer`)
  app = await electron.launch({ args: [ROOT], cwd: ROOT })
  page = await app.firstWindow()
  page.setDefaultTimeout(15_000)
  await page.locator('input[type=password]').waitFor()
})
test.afterAll(async () => {
  await app?.close()
})

const input = (p: Page): ReturnType<Page['locator']> => p.locator('input:not([type=password])')
const alert = (p: Page): ReturnType<Page['locator']> => p.getByRole('alert')

async function tryServer(p: Page, text: string): Promise<void> {
  await input(p).fill(text)
  await p.keyboard.press('Enter')
}

test('the sign-in form names its server and leads to the server choice', async () => {
  const host = serverUrl().replace(/^https:\/\//, '')
  await expect(page.getByText(host)).toBeVisible()
  await page.getByRole('button', { name: /Change server|Changer de serveur/ }).click()
  await expect(input(page)).toBeFocused()
  await expect(page.getByText(host)).toBeVisible()
})

test('says why a server cannot be used', async () => {
  await tryServer(page, 'http://erp.example.com')
  await expect(alert(page)).toContainText(/http:\/\//)

  await tryServer(page, '-bad-')
  await expect(alert(page)).toContainText(/company-a|entreprise-a/)

  // A code with no server behind it.
  await tryServer(page, 'zz-no-such-company-e2e')
  await expect(alert(page)).toContainText('zz-no-such-company-e2e')

  // Nothing listens there.
  await tryServer(page, 'http://127.0.0.1:9')
  await expect(alert(page)).toContainText('http://127.0.0.1:9')

  // A server answers, but no Stempy server is at that path.
  await tryServer(page, `${serverUrl()}/nope`)
  await expect(alert(page)).toContainText(/Stempy/)
  await expect(alert(page)).toContainText(`${serverUrl()}/nope`)
})

test('Back returns to the sign-in form, unchanged', async () => {
  await page.getByRole('button', { name: /Back|Retour/ }).click()
  await expect(page.locator('input[type=password]')).toBeVisible()
})

test('a server that answers is kept, and the sign-in form follows', async () => {
  await page.getByRole('button', { name: /Change server|Changer de serveur/ }).click()
  await tryServer(page, serverUrl())
  await expect(page.locator('input[type=password]')).toBeVisible()
  const userData = await app.evaluate(({ app: electronApp }) => electronApp.getPath('userData'))
  const stored = JSON.parse(readFileSync(join(userData, 'machine.json'), 'utf8'))
  expect(stored).toMatchObject({ version: 1, serverUrl: serverUrl() })
  expect(stored.installId).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/
  )
  expect(existsSync(join(userData, 'server.json'))).toBe(false)
})
