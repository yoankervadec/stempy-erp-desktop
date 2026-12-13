import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, grid, launch, MOD, needsServer } from './app'

/**
 * Filters: a guided filter opened again and changed, and filters typed as text
 * in the advanced mode (NAV's syntax), a reference among them. Read-only; the
 * pane's mode is put back to Simple at the end. Needs the dev data: customers
 * CA000001 (Yoan Kervadec) and CA000002 (Blanche Kervadec).
 */
needsServer()

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launch())
})
test.afterAll(async () => {
  await pane(page)
    .getByRole('radio', { name: 'Simple' })
    .check({ force: true })
    .catch(() => {})
  await app?.close()
})

const pane = (p: Page): ReturnType<Page['locator']> =>
  p.getByRole('complementary', { name: 'Filters' })
const rows = (p: Page): ReturnType<Page['locator']> => grid(p).locator('tbody tr')

/** A field's label as /meta gives it (the language may be either). */
async function label(p: Page, resource: string, name: string): Promise<string> {
  return p.evaluate(
    async ([r, n]) => {
      const meta = (await window.stempy.api.request({ method: 'GET', path: '/meta' })).body as {
        resources: { key: string; fields: { name: string; label: string }[] }[]
      }
      return meta.resources.find((x) => x.key === r)!.fields.find((f) => f.name === n)!.label
    },
    [resource, name]
  )
}

async function openPane(p: Page): Promise<void> {
  if (!(await pane(p).isVisible())) await p.keyboard.press('Shift+F3')
  await expect(pane(p)).toBeVisible()
}

async function mode(p: Page, name: 'Simple' | 'Advanced'): Promise<void> {
  await pane(p).getByText(name, { exact: true }).click()
}

/** Types a field's name and Enter, once its option is highlighted (a moment after it shows). */
async function pickField(p: Page, fieldLabel: string): Promise<void> {
  await pane(p).getByRole('combobox', { name: 'Field' }).fill(fieldLabel)
  await p
    .locator('[role=option][data-combobox-selected]')
    .filter({ hasText: new RegExp(`^${fieldLabel}$`) })
    .waitFor()
  await p.keyboard.press('Enter')
}

/** Advanced: a new filter on a field, typed as text. */
async function typeFilter(p: Page, fieldLabel: string, text: string): Promise<void> {
  await pane(p).getByText('Add filter').click()
  await pickField(p, fieldLabel)
  const input = pane(p).getByRole('textbox', { name: fieldLabel, exact: true })
  await input.fill(text)
  await input.press('Enter')
}

test('a guided filter opens again with its value and can be changed', async () => {
  await goTo(page, 'Customers')
  await openPane(page)
  await mode(page, 'Simple')
  const name = await label(page, 'customer', 'name')
  await pane(page).getByText('Add filter').click()
  await pickField(page, name)
  await pane(page).getByRole('textbox', { name: 'Value' }).fill('Blanche')
  await pane(page).getByRole('button', { name: 'Apply' }).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toContainText('Blanche')

  await pane(page).getByTitle('Edit filter').click()
  const value = pane(page).getByRole('textbox', { name: 'Value' })
  await expect(value).toHaveValue('Blanche')
  await value.fill('Yoan')
  await pane(page).getByRole('button', { name: 'Apply' }).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toContainText('Yoan')

  // The same filter in the advanced mode: its text, open to change.
  await mode(page, 'Advanced')
  const typed = pane(page).getByRole('textbox', { name, exact: true })
  await expect(typed).toHaveValue('*Yoan*')
  await typed.fill('*Kervadec*')
  await typed.press('Enter')
  await expect(rows(page)).toHaveCount(2)
  await pane(page).getByRole('button', { name: 'Remove this filter' }).click()
})

test('the advanced mode reads NAV filters: or, wildcards, empty, errors', async () => {
  await goTo(page, 'Customers')
  await openPane(page)
  await mode(page, 'Advanced')
  const number = await label(page, 'customer', 'customerNo')
  await typeFilter(page, number, 'CA000002')
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toContainText('CA000002')

  const input = pane(page).getByRole('textbox', { name: number, exact: true })
  await input.fill('CA000001|CA000002')
  await input.press('Enter')
  await expect(rows(page)).toHaveCount(2)

  // Every customer numbered CA... but CA000001: as many as the dev data holds.
  const others = await page.evaluate(async () => {
    const r = await window.stempy.api.request({
      method: 'QUERY',
      path: '/masterdata/customers',
      body: { where: { field: 'customerNo', op: 'startsWith', value: 'CA' }, page: { limit: 200 } }
    })
    const numbers = (r.body as { data: { customerNo: string }[] }).data.map((c) => c.customerNo)
    return { all: numbers.length, others: numbers.filter((n) => n !== 'CA000001').length }
  })
  await input.fill('<>CA000001&CA*')
  await input.press('Enter')
  await expect(rows(page)).toHaveCount(Math.min(others.others, 50))
  await expect(rows(page).filter({ hasText: 'CA000002' })).toHaveCount(1)
  await expect(rows(page).filter({ hasText: 'CA000001' })).toHaveCount(0)

  // Not applied: the message says why, the list stays as it was.
  await input.fill("'CA0")
  await input.press('Enter')
  await expect(pane(page).getByText("Can't read this filter")).toBeVisible()
  await expect(rows(page)).toHaveCount(Math.min(others.others, 50))

  await input.fill("''")
  await input.press('Enter')
  await expect(page.getByText('No records', { exact: false }).or(rows(page)).first()).toBeVisible()
  await expect(grid(page).locator('tbody tr', { hasText: 'CA00000' })).toHaveCount(0)

  // Blank: the filter goes.
  await input.fill('')
  await input.press('Enter')
  await expect(pane(page).getByText('No filters')).toBeVisible()
  await expect(rows(page).filter({ hasText: /^CA/ })).toHaveCount(Math.min(others.all, 50))
})

test('a reference is filtered by its number: the target is looked up', async () => {
  await goTo(page, 'Sales invoices')
  await openPane(page)
  await mode(page, 'Advanced')
  const customer = await label(page, 'salesInvoice', 'customerId')
  const all = await page.evaluate(async () => {
    const r = await window.stempy.api.request({
      method: 'QUERY',
      path: '/sales/invoices',
      body: { page: { limit: 200 } }
    })
    return (r.body as { data: { _refs?: { customerId?: { title: string } } }[] }).data.map(
      (x) => x._refs?.customerId?.title ?? ''
    )
  })
  const expected = all.filter((t) => t === 'CA000002').length
  await typeFilter(page, customer, 'CA000002')
  if (expected === 0) {
    await expect(rows(page).filter({ hasText: 'CA000001' })).toHaveCount(0)
  } else {
    await expect(rows(page).filter({ hasText: 'CA000002' })).toHaveCount(Math.min(expected, 50))
    await expect(rows(page).filter({ hasText: 'CA000001' })).toHaveCount(0)
  }
  await pane(page).getByRole('button', { name: 'Remove this filter' }).click()
})

test('a pattern with wildcards anywhere is sent as like; the cheatsheets open', async () => {
  await goTo(page, 'Customers')
  await openPane(page)
  await mode(page, 'Advanced')
  const name = await label(page, 'customer', 'name')
  const names = await page.evaluate(async () => {
    const r = await window.stempy.api.request({
      method: 'QUERY',
      path: '/masterdata/customers',
      body: { page: { limit: 200 } }
    })
    return (r.body as { data: { name: string }[] }).data.map((x) => x.name)
  })
  const expected = names.filter((n) => /adec$/i.test(n)).length
  await typeFilter(page, name, '*adec')
  if (expected === 0) {
    await expect(page.getByText('No records', { exact: false })).toBeVisible()
  } else {
    await expect(rows(page)).toHaveCount(Math.min(expected, 50))
  }
  const input = pane(page).getByRole('textbox', { name, exact: true })
  await input.fill('')
  await input.press('Enter')
  await expect(pane(page).getByText('No filters')).toBeVisible()

  // The filter syntax, from the pane's "?".
  await pane(page).getByRole('button', { name: 'Filter syntax' }).click()
  const sheet = page.getByRole('dialog', { name: 'Filter syntax' })
  await expect(sheet.getByText('w*od', { exact: false })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()

  // The shortcuts, with this page's own first.
  await grid(page).focus()
  await page.keyboard.press(`${MOD}+/`)
  const keys = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(keys.getByText('On this page')).toBeVisible()
  await expect(keys.getByText('Shift+F3').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(keys).toBeHidden()
})

test('Escape closes an open dropdown first, then the filter being made', async () => {
  await goTo(page, 'Customers')
  await openPane(page)
  await mode(page, 'Simple')
  await pane(page).getByText('Add filter').click()
  const field = pane(page).getByRole('combobox', { name: 'Field' })
  await field.click()
  await expect(page.getByRole('option').first()).toBeVisible()
  await field.press('Escape')
  await expect(page.getByRole('option')).toHaveCount(0)
  await expect(field).toBeVisible()
  await field.press('Escape')
  await expect(field).toHaveCount(0)
})
