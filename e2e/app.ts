import { _electron as electron, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Where the repository is: the app is launched from it (package.json main: out/main). */
export const ROOT = join(__dirname, '..')

export const isMac = process.platform === 'darwin'
/** Cmd on a Mac, Ctrl elsewhere, as the app's "mod". */
export const MOD = isMac ? 'Meta' : 'Control'

/**
 * A profile (user data folder) of its own, kept across relaunches: this computer's
 * session, pairing and preferences are left alone.
 */
export function ownProfile(): { arg: string; remove: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'stempy-e2e-'))
  return {
    arg: `--user-data-dir=${dir}`,
    remove: () => rmSync(dir, { recursive: true, force: true })
  }
}

/** The server the build points at: .env's MAIN_VITE_SERVER_URL (as electron-vite reads it). */
export function serverUrl(): string {
  const fromEnv = process.env.MAIN_VITE_SERVER_URL
  if (fromEnv) return fromEnv
  try {
    const line = readFileSync(join(ROOT, '.env'), 'utf8')
      .split('\n')
      .find((l) => l.startsWith('MAIN_VITE_SERVER_URL='))
    if (line) return line.slice('MAIN_VITE_SERVER_URL='.length).trim()
  } catch {
    // No .env: the app's own default.
  }
  return 'http://localhost:8080'
}

/** Whether the server answers at all (any HTTP status will do). */
async function serverReachable(): Promise<boolean> {
  try {
    await fetch(`${serverUrl()}/meta`, { signal: AbortSignal.timeout(3000) })
    return true
  } catch {
    return false
  }
}

const user = process.env.STEMPY_E2E_USER
const password = process.env.STEMPY_E2E_PASSWORD

/**
 * Skips the file's tests unless there is a user to sign in as and a server to
 * reach, so `npm run test:e2e` never fails on a machine without them.
 */
export function needsServer(): void {
  test.skip(!user || !password, 'STEMPY_E2E_USER and STEMPY_E2E_PASSWORD are not set')
  test.beforeAll(async () => {
    test.skip(!(await serverReachable()), `the server at ${serverUrl()} does not answer`)
  })
}

/** The user the tests sign in as (STEMPY_E2E_USER), for specs that set up data through the API. */
export function e2eUser(): { userNo: string; password: string } {
  return { userNo: user!, password: password! }
}

/**
 * Starts the built app and signs in, as STEMPY_E2E_USER unless told otherwise. In a
 * profile of its own, removed once the app closes.
 */
export async function launch(
  as: { userNo: string; password: string } = e2eUser()
): Promise<{ app: ElectronApplication; page: Page }> {
  const profile = ownProfile()
  const app = await electron.launch({ args: [ROOT, profile.arg], cwd: ROOT })
  app.on('close', profile.remove)
  // Again at the end: the app, still shutting down, may have made the folder anew.
  process.once('exit', profile.remove)
  const page = await app.firstWindow()
  page.setDefaultTimeout(8_000)
  await page.locator('input[type=password], h1').first().waitFor()
  if (await page.locator('input[type=password]').count()) {
    await page.locator('input').first().fill(as.userNo)
    await page.locator('input[type=password]').fill(as.password)
    await page.keyboard.press('Enter')
  }
  await page.locator('h1').first().waitFor()
  return { app, page }
}

/**
 * Opens a page through the command bar, as a user would: its Go to entry, whatever
 * the bar remembers having run for that text (a recent run of it, say).
 */
export async function goTo(page: Page, label: string): Promise<void> {
  await page.keyboard.press(`${MOD}+k`)
  await page.keyboard.insertText(label)
  await page.locator('[role=option][data-command^="page:"]', { hasText: label }).first().click()
  await page.locator('h1', { hasText: label }).waitFor()
}

/** The text a copy put on the system clipboard. */
export function clipboardText(app: ElectronApplication): Promise<string> {
  return app.evaluate(async ({ clipboard }) => clipboard.readText())
}

/** The list's grid (the one the keyboard moves in). */
export const grid = (page: Page): ReturnType<Page['locator']> =>
  page.locator('table[tabindex="0"]').first()

/** Opens a page through a deep link (stempy://<company><path>) pasted into the app. */
export async function openLink(app: ElectronApplication, page: Page, path: string): Promise<void> {
  const company = await page.evaluate(async () => {
    const info = await window.stempy.session.get()
    return info?.companies.find((c) => c.id === info.companyId)?.code
  })
  await app.evaluate(
    async ({ clipboard }, link) => clipboard.writeText(link),
    `stempy://${company}${path}`
  )
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press(`${MOD}+v`)
}
