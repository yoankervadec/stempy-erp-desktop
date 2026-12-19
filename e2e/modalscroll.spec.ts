import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, grid, launch, needsServer } from './app'

/**
 * A large record modal never scrolls sideways, only a table in it; the record's own
 * scrollbar still sits at the modal's edge. Read-only; needs product PR0001 with a
 * category (a record with a table and no FactBox pane).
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

test('a record modal with a table does not scroll sideways', async () => {
  await goTo(page, 'Products')
  await grid(page)
    .locator('tbody tr')
    .filter({ hasText: 'PR0001' })
    .first()
    .locator('td')
    .first()
    .locator('span')
    .first()
    .click()
  const modals = page.locator('section.mantine-Modal-content')
  await modals.nth(0).getByRole('button', { name: 'Open record' }).first().click()
  await expect(modals).toHaveCount(2)
  await expect(modals.nth(1).locator('table').first()).toBeVisible()

  const { sideways, gap } = await modals.nth(1).evaluate((modal) => {
    const sideways: string[] = []
    for (const el of [modal, ...Array.from(modal.querySelectorAll<HTMLElement>('*'))]) {
      // A table's own scroll container may scroll sideways; nothing else.
      if (el.closest('.mantine-ScrollArea-root')) continue
      const x = getComputedStyle(el).overflowX
      if ((x === 'auto' || x === 'scroll') && el.scrollWidth > el.clientWidth)
        sideways.push(`${el.tagName}.${el.className}`)
    }
    // The record's scroll box: the tabs' panel holder, or the details box.
    const box = Array.from(modal.querySelectorAll<HTMLElement>('div')).find(
      (d) =>
        getComputedStyle(d).overflowY === 'auto' &&
        d.scrollHeight >= d.clientHeight &&
        d.querySelector('table')
    )
    const gap = box ? modal.getBoundingClientRect().right - box.getBoundingClientRect().right : -1
    return { sideways, gap }
  })
  expect(sideways).toEqual([])
  // The record's scrollbar at the modal's edge (its border aside).
  expect(gap).toBeGreaterThanOrEqual(0)
  expect(gap).toBeLessThanOrEqual(2)
})
