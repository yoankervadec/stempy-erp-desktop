import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { e2eUser, needsServer, ROOT, serverUrl } from './app'

/**
 * "Stay signed in" (ROADMAP item 4, session 4 of
 * docs/plans/2026-12-12-server-updates.md): ticked, the account token is kept in
 * session.json as safeStorage ciphertext, and a relaunch restores the session
 * with GET /auth/session; unticked or signed out, nothing is kept; a kept token
 * the server no longer knows (401) is dropped and the form shows. Signs in as
 * STEMPY_E2E_USER and writes nothing on the server. It leaves no session kept
 * (the other specs expect the sign-in form, or a session as that user).
 */
needsServer()
test.describe.configure({ mode: 'serial' })

let app: ElectronApplication | undefined

async function start(): Promise<ElectronApplication> {
  app = await electron.launch({ args: [ROOT], cwd: ROOT })
  const page = await app.firstWindow()
  page.setDefaultTimeout(10_000)
  // The sign-in form, or a restored session's home page.
  await page.locator('input[type=password], h1').first().waitFor()
  return app
}

async function stop(): Promise<void> {
  await app?.close()
  app = undefined
}

async function sessionFile(a: ElectronApplication): Promise<string> {
  return join(await a.evaluate(({ app: e }) => e.getPath('userData')), 'session.json')
}

/** The account token kept for this server (ciphertext), if any. */
function keptFor(path: string): string | undefined {
  if (!existsSync(path)) return undefined
  const file = JSON.parse(readFileSync(path, 'utf8')) as {
    servers?: Record<string, { account?: string }>
  }
  return file.servers?.[serverUrl()]?.account
}

async function signIn(a: ElectronApplication, stay: boolean): Promise<void> {
  const page = await a.firstWindow()
  await page.locator('input').first().fill(e2eUser().userNo)
  await page.locator('input[type=password]').fill(e2eUser().password)
  const box = page.getByRole('checkbox', { name: 'Stay signed in' })
  await expect(box).not.toBeChecked()
  if (stay) await box.check()
  await page.keyboard.press('Enter')
  await page.locator('h1').first().waitFor()
}

async function signedIn(a: ElectronApplication): Promise<boolean> {
  const page = await a.firstWindow()
  return page.evaluate(async () => (await window.stempy.session.get()) !== null)
}

async function signOut(a: ElectronApplication): Promise<void> {
  const page = await a.firstWindow()
  await page.evaluate(() => window.stempy.session.logout())
}

test.afterAll(async () => {
  // Whatever failed: no session kept for the next specs.
  const a = app ?? (await start())
  if (await signedIn(a)) await signOut(a)
  await stop()
})

test('ticked: a relaunch is signed in, and only ciphertext is kept', async () => {
  let a = await start()
  if (await signedIn(a)) {
    await signOut(a)
    await stop()
    a = await start()
  }
  await signIn(a, true)
  const path = await sessionFile(a)
  const cipher = keptFor(path)
  expect(cipher).toMatch(/^[A-Za-z0-9+/]+={0,2}$/)
  // A token is 43 base64url characters; safeStorage's ciphertext is longer and not it.
  expect(cipher).not.toMatch(/^[A-Za-z0-9_-]{43}$/)
  await stop()

  a = await start()
  const page = await a.firstWindow()
  await expect(page.locator('input[type=password]')).toHaveCount(0)
  const info = await page.evaluate(() => window.stempy.session.get())
  expect(info?.user.userNo.toUpperCase()).toBe(e2eUser().userNo.toUpperCase())
  expect(info?.companyId).not.toBeNull()
})

test('signed out: the kept session is forgotten', async () => {
  const a = app!
  const path = await sessionFile(a)
  await signOut(a)
  expect(keptFor(path)).toBeUndefined()
  await stop()
  const b = await start()
  await expect((await b.firstWindow()).locator('input[type=password]')).toBeVisible()
})

test('unticked: nothing is kept, and a relaunch shows the form', async () => {
  const a = app!
  await signIn(a, false)
  expect(keptFor(await sessionFile(a))).toBeUndefined()
  await stop()
  const b = await start()
  await expect((await b.firstWindow()).locator('input[type=password]')).toBeVisible()
})

test('a kept token the server no longer knows is dropped (401), and the form shows', async () => {
  const a = app!
  const path = await sessionFile(a)
  // A token the server never issued, encrypted as the app would keep it.
  const cipher = await a.evaluate(({ safeStorage }) =>
    safeStorage.encryptString('x'.repeat(43)).toString('base64')
  )
  await stop()
  writeFileSync(
    path,
    JSON.stringify({ version: 1, servers: { [serverUrl()]: { account: cipher } } })
  )
  const b = await start()
  await expect((await b.firstWindow()).locator('input[type=password]')).toBeVisible()
  expect(keptFor(path)).toBeUndefined()
})
