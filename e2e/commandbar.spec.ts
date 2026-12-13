import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, grid, launch, MOD, needsServer } from './app'

/**
 * The command bar opens in place, over its trigger in the header (as VS Code's), and
 * the header stays above every modal: in view, usable, the grey layer under it.
 * Read-only; needs a customer in the dev data.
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

const input = (p: Page): ReturnType<Page['getByRole']> =>
  p.getByRole('textbox', { name: 'Search pages and commands' })
const palette = (p: Page): ReturnType<Page['locator']> =>
  p.getByRole('dialog', { name: 'Search pages and commands' })
const trigger = (p: Page): ReturnType<Page['getByRole']> =>
  p.getByRole('button', { name: /Search pages and commands/ })
const modals = (p: Page): ReturnType<Page['locator']> => p.locator('section.mantine-Modal-content')

/** The element drawn at the centre of a box: what a click there would hit. */
async function topmostAt(locator: ReturnType<Page['locator']>): Promise<boolean> {
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return hit !== null && el.contains(hit)
  })
}

async function openCustomer(): Promise<void> {
  await goTo(page, 'Customers')
  await grid(page).locator('tbody tr').first().locator('td').first().locator('span').first().click()
  await expect(modals(page)).toHaveCount(1)
}

test('it opens in place over its trigger, animates every time, and closes on a click elsewhere', async () => {
  for (let i = 0; i < 2; i++) {
    await trigger(page).click()
    await expect(input(page)).toBeFocused()
    expect(await palette(page).evaluate((el) => getComputedStyle(el).animationName)).toContain(
      'palette-in'
    )
    await palette(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
    // Its input is where the trigger was: the panel's top at the trigger's.
    const [box, at] = await Promise.all([palette(page).boundingBox(), trigger(page).boundingBox()])
    expect(Math.abs(box!.y - at!.y)).toBeLessThanOrEqual(2)
    // Not part of the title bar's drag region, which would take the real mouse.
    expect(
      await palette(page)
        .locator('[role=option]')
        .first()
        .evaluate((el) => getComputedStyle(el).getPropertyValue('-webkit-app-region'))
    ).toBe('no-drag')
    // No grey layer.
    await expect(page.locator('.mantine-Modal-overlay')).toHaveCount(0)
    if (i === 0) await page.keyboard.press('Escape')
    else await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height + 40)
    await expect(palette(page)).toBeHidden()
  }
})

test('the header stays above an open record, its grey layer underneath', async () => {
  await openCustomer()
  const header = page.locator('header').first()
  const height = (await header.boundingBox())!.height
  const overlay = page.locator('.mantine-Modal-overlay').first()
  expect((await overlay.boundingBox())!.y).toBeCloseTo(height, 0)
  expect(await topmostAt(trigger(page))).toBe(true)

  // The bar opens over the record, in front of it; Escape closes the bar only, and the
  // focus goes back into the record.
  const focused = await page.evaluate(() => document.activeElement?.closest('section') !== null)
  await page.keyboard.press(`${MOD}+k`)
  await expect(input(page)).toBeFocused()
  expect(await topmostAt(palette(page).getByRole('listbox'))).toBe(true)
  // Its list scrolls with the wheel, though a record holds the page's scroll.
  await page.keyboard.insertText('e')
  const list = palette(page).getByRole('listbox')
  expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  await list.hover()
  await page.mouse.wheel(0, 200)
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await expect(palette(page)).toBeHidden()
  await expect(modals(page)).toHaveCount(1)
  expect(focused).toBe(true)
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.closest('section') !== null))
    .toBe(true)

  // A page from the header's menu bar opens, closing the record.
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('button').first().click()
  const item = page.getByRole('menuitem').first()
  await item.click()
  await expect(modals(page)).toHaveCount(0)
})

test('it matches loosely, and puts first what was run before for the same text', async () => {
  await page.keyboard.press('Escape')
  await page.keyboard.press(`${MOD}+k`)
  const options = palette(page).getByRole('option')
  // Letters left out of a word.
  await page.keyboard.insertText('custmr')
  await expect(options.first()).toHaveText(/^Customers/)
  // "sls" matches several (Sales ...): run the second one, then type it again.
  await input(page).fill('sls')
  await expect(options.nth(1)).toBeVisible()
  const second = (await options.nth(1).innerText()).split('\n')[0]
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(palette(page)).toBeHidden()
  await page.keyboard.press(`${MOD}+k`)
  await page.keyboard.insertText('sls')
  await expect(options.first()).toHaveText(new RegExp(`^${second}`))
  await page.keyboard.press('Escape')
})

/** The bar's input is the focused element (whether the window has the OS's focus or not). */
const inputHasFocus = (): Promise<boolean> =>
  page.evaluate(
    () => document.activeElement?.getAttribute('aria-label') === 'Search pages and commands'
  )

test('hovering the menu bar while it is open opens no menu, and its keys stay in it', async () => {
  const menuButton = page.getByRole('navigation', { name: 'Menu' }).getByRole('button').nth(1)
  // A menu open on hover closes as the bar opens.
  await menuButton.hover()
  await expect(page.getByRole('menuitem').first()).toBeVisible()
  await page.keyboard.press(`${MOD}+k`)
  await expect.poll(inputHasFocus).toBe(true)
  await expect(page.getByRole('menuitem')).toHaveCount(0)
  // Hovering opens none while the bar is open.
  await page.mouse.move(0, 0)
  await menuButton.hover()
  await page.waitForTimeout(300)
  await expect(page.getByRole('menuitem')).toHaveCount(0)
  await expect.poll(inputHasFocus).toBe(true)
  await page.keyboard.press('Escape')
  await expect(palette(page)).toBeHidden()
})

test('a menu opened by hovering leaves the focus in the field; one opened by a click takes it', async () => {
  await goTo(page, 'Customers')
  const search = page.getByRole('textbox', { name: 'Search', exact: true })
  await search.click()
  await search.pressSequentially('ab')
  const menuButton = page.getByRole('navigation', { name: 'Menu' }).getByRole('button').nth(1)
  await menuButton.hover()
  await expect(page.getByRole('menuitem').first()).toBeVisible()
  await page.waitForTimeout(200)
  const searchHasFocus = (): Promise<boolean> =>
    search.evaluate((el) => document.activeElement === el)
  expect(await searchHasFocus()).toBe(true)
  await page.keyboard.type('c')
  await expect(search).toHaveValue('abc')
  // Clicked, the menu takes the focus (the keyboard walks it), and gives it back to the
  // field as it closes.
  await menuButton.click()
  await expect
    .poll(() => page.evaluate(() => !!document.activeElement?.closest('[role=menu]')))
    .toBe(true)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menuitem')).toHaveCount(0)
  await expect.poll(searchHasFocus).toBe(true)
  await search.fill('')
})
