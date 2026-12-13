import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launch, needsServer } from './app'

/** The command bar drops in each time it opens (a short keyframe), and closes at once. */
needsServer()

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launch())
})
test.afterAll(async () => {
  await app?.close()
})

test('the command bar animates as it opens, every time', async () => {
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: /Search pages and commands/ }).click()
    const input = page.getByRole('textbox', { name: 'Search pages and commands' })
    await expect(input).toBeFocused()
    const animation = await input.evaluate(
      (el) => getComputedStyle(el.closest('.mantine-Modal-content')!).animationName
    )
    expect(animation).toContain('palette-in')
    await page.keyboard.press('Escape')
    await expect(input).toBeHidden()
  }
})
