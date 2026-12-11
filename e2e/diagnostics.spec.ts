import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { clipboardText, goTo, launch, MOD, needsServer } from './app'

/**
 * The app's log file and "Copy Diagnostics". Read-only: the one failing request
 * is a GET on a path the server does not have.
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

const MISSING = '/e2e-diagnostics-missing'

test('the command bar copies the diagnostics: app, server, session, windows, failures, log', async () => {
  await goTo(page, 'Customers')
  const status = await page.evaluate(
    async (path) => (await window.stempy.api.request({ method: 'GET', path })).status,
    MISSING
  )
  expect(status).toBe(404)

  await page.keyboard.press(`${MOD}+k`)
  await page.keyboard.insertText('Copy diagnostics')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Diagnostics copied', { exact: false })).toBeVisible()

  const text = await clipboardText(app)
  expect(text).toMatch(/^Stempy ERP diagnostics, \d{4}-/)
  expect(text).toMatch(/\nApp: +\S+/)
  expect(text).toMatch(/\nInstall: +[0-9a-f-]{36}\n/)
  expect(text).toMatch(/\nServer: +http/)
  expect(text).toContain(`Session:  ${process.env.STEMPY_E2E_USER} (id `)
  expect(text).toMatch(
    /\n {2}main {2}\/r\/customer {2}\(api \d+, company \S+, language (fr|en), zoom \d+ %/
  )
  expect(text).toContain(`GET ${MISSING} 404`)
  expect(text).toMatch(/\[http\] QUERY \/\S+ 200 \d+ms/)
  expect(text).not.toMatch(/Bearer|token/i)
  expect(text).not.toContain(process.env.STEMPY_E2E_PASSWORD!)
})

test('Help > Copy Diagnostics works from the application menu', async () => {
  const labels = await app.evaluate(({ Menu }) => {
    const help = Menu.getApplicationMenu()?.items.find((i) => i.role === 'help')
    return help?.submenu?.items.map((i) => i.label) ?? []
  })
  expect(labels).toContain('Copy Diagnostics')
  await app.evaluate(({ clipboard }) => clipboard.writeText(''))
  await page.bringToFront()
  await app.evaluate(({ BrowserWindow, Menu }) => {
    BrowserWindow.getAllWindows()[0].focus()
    const help = Menu.getApplicationMenu()?.items.find((i) => i.role === 'help')
    help?.submenu?.items.find((i) => i.label === 'Copy Diagnostics')?.click()
  })
  await expect.poll(() => clipboardText(app)).toMatch(/^Stempy ERP diagnostics/)
})

test('the log file holds the sign-in and the requests, never the password', async () => {
  const dir = await app.evaluate(({ app: electronApp }) => electronApp.getPath('logs'))
  const log = readFileSync(join(dir, 'main.log'), 'utf8')
  expect(log).toContain(`[session] ${process.env.STEMPY_E2E_USER}: signed in`)
  expect(log).toContain(`GET ${MISSING} 404`)
  expect(log).not.toContain(process.env.STEMPY_E2E_PASSWORD!)
})
