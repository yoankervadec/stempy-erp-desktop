import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import { randomBytes } from 'crypto'
import type { ApiRequest } from '../src/shared/bridge'
import { call, findOne, signIn, upsert, type Json } from './api'
import { e2eUser, needsServer, ownProfile, ROOT } from './app'

/**
 * A day at the till (API_GUIDE 13k to 13p), typed as a cashier and a scanner would:
 * open, sell (scan, refused code, discount approved by a supervisor, card and cash),
 * hold and resume, an answer lost on the network, a return, a post-void, a return
 * without a receipt, a payment on account, a sale without taxes for another
 * salesperson, a price adjustment, a past price, close.
 *
 * Writes to the server: runs only with STEMPY_E2E_WRITE=1, and posts for real (two
 * sales' worth of stock, sales and cash entries in the company). As STEMPY_E2E_USER
 * (who must hold every permission) it sets up, and reuses on later runs, at the
 * company's first store: the workstation, the register and the user E2E-POS /
 * E2E_STORE of pos-signin.spec.ts (a store account without any back-office role), the
 * reason codes E2E_IN and E2E_OUT (to a card tender's account), the POS roles E2E_CASHIER and E2E_SUPERVISOR, and the employees 9001
 * and 9002. It needs another register to take the till's cash account from the first
 * time, and the products PR0001 and PR0002 with a price; it makes the service
 * E2EDROP1 and changes its price twice a run.
 */
needsServer()
test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')
test.describe.configure({ mode: 'serial' })

const CLERK = { no: '9001', pin: '135790' }
const SUPERVISOR = { no: '9002', pin: '246802' }
const STORE_USER = 'E2E_STORE'
const profile = ownProfile()
const storePassword = `E2e-${randomBytes(9).toString('base64url')}`

let admin: string
let workstationId: number
let app: ElectronApplication | undefined
let page: Page
let receiptNo: string

const bar = (label: string | RegExp): ReturnType<Page['locator']> =>
  page.getByRole('textbox', { name: label, exact: true })
const button = (name: string | RegExp): ReturnType<Page['locator']> =>
  page.getByRole('button', { name })
const cart = (): ReturnType<Page['locator']> => page.locator('[data-pos-cart]')
const line = (name: string): ReturnType<Page['locator']> =>
  cart().locator('> *', { hasText: name }).first()
const done = (): ReturnType<Page['locator']> => page.locator('[data-pos-done]')

/** Types in the input bar, wherever it is, and Enter. */
async function enter(text: string): Promise<void> {
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
}

async function staff(who: { no: string; pin: string }, id: string): Promise<void> {
  await bar(id).fill(who.no)
  await bar(id).press('Enter')
  await bar('PIN').fill(who.pin)
  await bar('PIN').press('Enter')
}

async function switchTo(who: { no: string; pin: string }): Promise<void> {
  await button('Switch cashier').click()
  await staff(who, 'Staff ID')
  await expect(page.locator('[data-pos-band]')).toContainText(`(${who.no})`)
}

/** Scans as soon as the bar takes them. */
async function scan(code: string): Promise<void> {
  await expect(bar('Scan or search')).toBeFocused()
  await enter(code)
}

const pos = async (request: ApiRequest): Promise<Json> =>
  (await page.evaluate((r) => window.stempy.api.request({ ...r, pos: true }), request)) as Json

/** What a run that failed half-way left open on the register. */
async function clearCart(): Promise<void> {
  const current = await pos({ method: 'GET', path: '/pos/carts/current' })
  if (current.status !== 200) return
  const { cart: open, checkout } = current.body as {
    cart: { id: number }
    checkout: { payments: { id: number; status: string }[] }
  }
  const at = `/pos/carts/${open.id}`
  for (const p of checkout.payments.filter((x) => x.status === 'APPROVED')) {
    await pos({ method: 'POST', path: `${at}/payments/${p.id}/void` })
  }
  const reason = await findOne(admin, '/pricing/reason-codes', 'kind', 'VOID')
  await pos({ method: 'POST', path: `${at}/void`, body: { reasonCode: reason?.code } })
}

test.beforeAll(async () => {
  admin = await signIn(e2eUser().userNo, e2eUser().password)
  const store = await findOne(admin, '/inventory/sites', 'kind', 'STORE')
  if (!store) throw new Error('the company has no store (scripts/seed-dev-data.py makes one)')

  const cashier = await upsert(admin, '/staff/pos-roles', 'code', {
    code: 'E2E_CASHIER',
    name: 'E2E cashier role',
    allPermissions: false,
    isEnabled: true,
    permissions: ['pos.sale.make']
  })
  const supervisor = await upsert(admin, '/staff/pos-roles', 'code', {
    code: 'E2E_SUPERVISOR',
    name: 'E2E supervisor role',
    allPermissions: true,
    isEnabled: true
  })
  for (const [who, name, role] of [
    [CLERK, 'E2E Clerk', cashier],
    [SUPERVISOR, 'E2E Supervisor', supervisor]
  ] as const) {
    const employee = await upsert(admin, '/staff/employees', 'employeeNo', {
      employeeNo: who.no,
      name,
      homeSiteId: store.id,
      posRoleId: role.id,
      isEnabled: true
    })
    await call(admin, 'POST', `/staff/employees/${String(employee.id)}/pin`, { pin: who.pin })
  }

  const card = await findOne(admin, '/pos/tender-types', 'kind', 'CARD')
  for (const [code, kind] of [
    ['E2E_IN', 'PAID_IN'],
    ['E2E_OUT', 'PAID_OUT']
  ]) {
    const values = { name: code, glAccountId: card?.glAccountId, isEnabled: true }
    // Its kind is fixed once created.
    const made = await findOne(admin, '/pricing/reason-codes', 'code', code)
    await upsert(admin, '/pricing/reason-codes', 'code', {
      code,
      ...values,
      ...(!made && { kind })
    })
  }
  const user =
    (await findOne(admin, '/access/users', 'userNo', STORE_USER)) ??
    (await call(admin, 'POST', '/access/users', { userNo: STORE_USER, name: 'E2E store' }))
  await call(admin, 'POST', `/access/users/${String(user.id)}/password`, {
    password: storePassword
  })
  await call(admin, 'PUT', `/access/members/${String(user.id)}`, {
    isEnabled: true,
    roles: []
  })
  await upsert(admin, '/devices/store-accounts', 'userId', {
    userId: user.id,
    siteId: store.id,
    isEnabled: true
  })
  let workstation = await upsert(admin, '/devices/workstations', 'code', {
    code: 'E2E-POS',
    description: 'E2E POS',
    siteId: store.id,
    isEnabled: true
  })
  workstationId = workstation.id as number
  if (!(await findOne(admin, '/pos/registers', 'code', 'E2E-POS'))) {
    const other = await findOne(admin, '/pos/registers', 'isEnabled', true)
    if (!other?.cashAccountId) throw new Error('no register to take a cash account from')
    await call(admin, 'POST', '/pos/registers', {
      code: 'E2E-POS',
      name: 'E2E till',
      storeId: store.id,
      workstationId,
      hasCashDrawer: true,
      cashAccountId: other.cashAccountId,
      isEnabled: true
    })
  }
  if (workstation.paired) {
    await call(admin, 'POST', `/devices/workstations/${workstationId}/unpair`)
    workstation = await call(admin, 'GET', `/devices/workstations/${workstationId}`)
  }

  app = await electron.launch({ args: [ROOT, profile.arg], cwd: ROOT })
  page = await app.firstWindow()
  page.setDefaultTimeout(10_000)
  const signInAs = async (userNo: string, password: string): Promise<void> => {
    await page.locator('input[type=password]').waitFor()
    await page.locator('input').first().fill(userNo)
    await page.locator('input[type=password]').fill(password)
    await page.keyboard.press('Enter')
    await page.locator('h1').first().waitFor()
  }
  // Paired as STEMPY_E2E_USER (a store account may not pair), then signed out.
  await signInAs(e2eUser().userNo, e2eUser().password)
  const paired = await page.evaluate(
    ([path, version]) => window.stempy.workstation.pair(path, version),
    [`/devices/workstations/${workstationId}/pair`, workstation.version as number] as const
  )
  if (paired.failure) throw new Error(`cannot pair here: ${paired.failure}`)
  expect(paired.response.status).toBe(200)
  await page.evaluate(() => window.stempy.session.logout())
  await page.reload()
  // A store account on its till: straight to the POS.
  await signInAs(STORE_USER, storePassword)
  await expect(bar('Staff ID')).toBeVisible()
})

test.afterAll(async () => {
  await app?.close()
  profile.remove()
  if (!admin || !workstationId) return
  const row = await call(admin, 'GET', `/devices/workstations/${workstationId}`)
  if (row.paired) await call(admin, 'POST', `/devices/workstations/${workstationId}/unpair`)
})

test('the supervisor opens the till on a counted float', async () => {
  await staff(SUPERVISOR, 'Staff ID')
  await expect(page.locator('[data-pos-band]')).toContainText('E2E Supervisor (9002)')
  await clearCart()
  const drawer = (await pos({ method: 'GET', path: '/pos/drawer' })).body as Json
  if (drawer.session) return // left open by a run that failed
  await button(/^Open the till/).click()
  // Two 50s, typed and Enter; then what is counted opens it.
  await page.keyboard.press('Enter')
  await enter('2')
  await expect(page.getByText('$100.00').first()).toBeVisible()
  await page.keyboard.press('F9')
  await expect(bar('Scan or search')).toBeFocused()
})

test('a sale: scans, a code nobody knows, an approved discount, card and cash', async () => {
  await switchTo(CLERK)
  await scan('PR0001')
  await scan('2*PR0002')
  await scan('999999999')
  await expect(cart().locator('[data-rejected]')).toContainText('999999999')
  await cart().locator('[data-rejected]').click()
  await expect(cart().locator('> *')).toHaveCount(2)
  await expect(line('PR0002')).toContainText('2')

  // Above the clerk's limit: a supervisor, at the same till; the clerk stays.
  await page.keyboard.press('F6')
  await enter('10')
  await staff(SUPERVISOR, "Approver's staff ID")
  await expect(page.getByText('Approved.', { exact: true })).toBeVisible()
  await expect(page.locator('[data-pos-band]')).toContainText('E2E Clerk (9001)')
  await expect(button(/^Discount/)).toContainText('-10 %')

  await page.keyboard.press('F9')
  await expect(page.locator('[data-pos-due]')).toBeVisible()
  const pad = page.getByRole('dialog')
  // One button for every card.
  await button('Credit/debit').click()
  await expect(pad).toContainText('Left to pay')
  await page.keyboard.press('Escape')
  await expect(pad).toHaveCount(0)
  // The server plays the terminal (pos.cardTerminal=MOCK): 1.01 is declined.
  const terminal = page.locator('[data-pos-terminal]')
  await expect(page.getByText('Test mode: no card is charged.')).toBeVisible()
  await button('Credit/debit').click()
  await enter('1.01')
  await expect(terminal).toContainText('$1.01')
  await expect(page.getByRole('alert')).toContainText('Card declined ($1.01)')
  // Never answered: nothing leaves the screen meanwhile, and it can be called off.
  await button('Credit/debit').click()
  await enter('1.02')
  await expect(terminal).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('F1')
  await expect(page.getByText('wait for it, or cancel it')).toBeVisible()
  await expect(terminal).toBeVisible()
  await button('Cancel the payment').click()
  await expect(terminal).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  // Approved; the till restarted meanwhile goes back to waiting for it.
  await button('Credit/debit').click()
  await enter('20')
  await expect(terminal).toBeVisible()
  await page.reload()
  await expect(terminal).toContainText('$20.00')
  // In the pane, and in the cart after its products; what was refused or called off is not.
  await expect(page.getByText('**** 0000')).toHaveCount(2)
  const paid = cart().locator('[data-paid]')
  await expect(paid).toHaveCount(1)
  await expect(paid).toContainText('$20.00')
  // The products alone are counted.
  await expect(page.locator('[data-pos-totals]')).toContainText(/Lines\s*2/)
  // A cheque wants its number and bank after the amount.
  await button('Cheque').click()
  await enter('10')
  await enter('123')
  await page.keyboard.press('Enter')
  // Refused by the server, said beside the field.
  await expect(page.getByRole('alert')).toContainText('Bank')
  await enter('E2E Bank')
  await expect(page.getByText('123 - E2E Bank')).toBeVisible()
  await expect(paid).toHaveCount(2)
  // By the keyboard: the arrows, Enter, and the rest in cash.
  await expect(bar('How it is paid')).toBeFocused()
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(pad).toContainText('Cash')
  await page.keyboard.press('Enter')
  await expect(bar('Paid: Enter to complete')).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(done()).toContainText('Sale complete')
  const receipt =
    (await done()
      .getByRole('heading', { name: /^Receipt/ })
      .textContent()) ?? ''
  receiptNo = receipt.replace('Receipt', '').trim()
  expect(receiptNo).toMatch(/^\d+-\d+$/)
  // No printer here: what it would have printed.
  await expect(done().locator('pre')).toContainText(receiptNo)
  await page.keyboard.press('Enter')
  await expect(page.getByText('Scan a product to start.')).toBeVisible()
})

test('products show a price and the stock; customers are found by name or number', async () => {
  await page.keyboard.press('F1')
  await page.keyboard.type('PR0001')
  const row = button(/PR0001/).first()
  await expect(row).toContainText('$')
  await expect(row).toContainText(/\d+ [A-Z]+/)
  await expect(page.getByRole('heading', { name: /^In stock/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  const customer = await findOne(admin, '/masterdata/customers', 'isEnabled', true)
  const no = String(customer?.customerNo)
  await page.keyboard.press('F2')
  await expect(page.getByText('Type 2 characters or more', { exact: false })).toBeVisible()
  await page.keyboard.type(no)
  await expect(button(new RegExp(no)).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(bar('Scan or search')).toBeFocused()
})

test('several products chosen, each quantity asked in the pad, then the cart', async () => {
  const pad = page.getByRole('dialog')
  await page.keyboard.press('F1')
  const chosen = page.locator('section [aria-pressed="true"]', { hasText: /PR000/ })
  const row = (no: string): ReturnType<Page['locator']> =>
    page.locator('main').getByRole('button', { name: new RegExp(no) })
  await expect(button(/^Add to the cart/)).toBeDisabled()
  // Chosen, and let go.
  await row('PR0001').click()
  await expect(chosen).toHaveCount(1)
  await row('PR0001').click()
  await expect(chosen).toHaveCount(0)
  await row('PR0002').click()
  // Kept through another search.
  await page.keyboard.type('PR0001')
  await expect(row('PR0002')).toHaveCount(0)
  await page.keyboard.press('Shift+Enter')
  await button('Add to the cart (2)').click()
  await expect(pad).toContainText('1 / 2 - PR0002')
  // Given up: nothing is added, the choice stays.
  await page.keyboard.press('Escape')
  await expect(pad).toHaveCount(0)
  await button('Add to the cart (2)').click()
  await pad.getByRole('button', { name: '3', exact: true }).click()
  await pad.getByRole('button', { name: 'Next' }).click()
  await expect(pad).toContainText('2 / 2 - PR0001')
  await enter('2')
  await expect(pad).toHaveCount(0)
  await expect(cart().locator('> *')).toHaveCount(2)
  await expect(line('PR0002').locator('span').first()).toHaveText('3')
  await expect(line('PR0001').locator('span').first()).toHaveText('2')

  // One product, found by typing over the cart: Enter asks how many.
  await expect(bar('Scan or search')).toBeFocused()
  await page.keyboard.type('PR000')
  await expect(bar('Search products')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(pad).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(bar('Scan or search')).toBeFocused()

  // The quantity of a line: its button, then a barcode scanned by mistake.
  await line('PR0001').click()
  await button(/^Change the quantity/).click()
  await enter('620004123456')
  await expect(pad.getByRole('alert')).toBeVisible()
  await expect(pad.getByRole('textbox')).toHaveValue('2')
  await enter('5')
  await expect(pad).toHaveCount(0)
  await expect(line('PR0001').locator('span').first()).toHaveText('5')
  // By the keyboard: Enter on the open line.
  await expect(bar('Scan or search')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(pad).toBeVisible()
  await page.keyboard.press('Escape')
  // A scan goes on with the sale, from the line.
  await scan('PR0002')
  await expect(line('PR0002').locator('span').first()).toHaveText('4')
  await expect(button(/^Change the quantity/)).toHaveCount(0)
})

test('the customer chosen shows in the place of the cart', async () => {
  const customer = await findOne(admin, '/masterdata/customers', 'isEnabled', true)
  const no = String(customer?.customerNo)
  const profile = page.getByRole('region', { name: 'Customer', exact: true }).first()
  await page.keyboard.press('F2')
  await page.keyboard.type(no)
  await expect(button('Choose this customer')).toBeEnabled()
  await page.keyboard.press('Enter')
  await expect(profile).toContainText(no)
  await expect(profile).toContainText(String(customer?.name))
  // Enter goes back to the cart; F2 shows them again.
  await expect(bar('Scan or search')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(cart()).toBeVisible()
  await page.keyboard.press('F2')
  await expect(profile).toContainText(no)
  await button(/^Walk-in customer/)
    .last()
    .click()
  await expect(cart()).toBeVisible()

  // The next test starts on an empty cart.
  for (const name of ['PR0001', 'PR0002']) {
    await line(name).click()
    await button(/^Remove/).click()
    await expect(line(name)).toHaveCount(0)
  }
  await button(/^Void/).click()
  await expect(page.getByText('Scan a product to start.')).toBeVisible()
})

test('credit gone since the payment on account: it is taken again, with an approval', async () => {
  const other = await findOne(admin, '/masterdata/customers', 'isEnabled', true)
  const account = {
    name: 'E2E Account',
    currencyId: other?.currencyId,
    countryCode: 'CA',
    isEnabled: true
  }
  const limit = (creditLimit: string): Promise<Json> =>
    upsert(admin, '/masterdata/customers', 'name', { ...account, creditLimit })
  const no = String((await limit('100000.00')).customerNo)
  // Who may not go over a limit.
  await switchTo(CLERK)
  await scan('PR0001')
  await expect(line('PR0001')).toContainText('$')
  await page.keyboard.press('F2')
  await page.keyboard.type(no)
  await expect(button('Choose this customer')).toBeEnabled()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Customer', exact: true }).first()).toContainText(
    no
  )
  await page.keyboard.press('Escape')
  await page.keyboard.press('F9')
  const onAccount = async (): Promise<void> => {
    await button('On account').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Next' }).click()
    // No purchase order.
    await expect(bar("Customer's purchase order")).toBeFocused()
    await page.keyboard.press('Enter')
  }
  await onAccount()
  await expect(bar('Paid: Enter to complete')).toBeFocused()

  // The back office lowers it meanwhile: no PIN would help the sale now.
  await limit('1.00')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Void the payment on account, then take it again')).toBeVisible()
  await expect(bar("Approver's staff ID")).toHaveCount(0)
  await button(/^Void$/).click()
  await onAccount()
  await expect(bar("Approver's staff ID")).toBeFocused()

  // Not sold: the next test starts on an empty cart.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape')
  await line('PR0001').click()
  await button(/^Remove/).click()
  await expect(line('PR0001')).toHaveCount(0)
  await button(/^Void/).click()
  await expect(page.getByText('Scan a product to start.')).toBeVisible()
})

test('a customer pays on their account, in cash: no products, the new balance', async () => {
  // Not E2E Account: what is paid here, run after run, would be credit it may buy with.
  const other = await findOne(admin, '/masterdata/customers', 'name', 'E2E Account')
  const payer = await upsert(admin, '/masterdata/customers', 'name', {
    name: 'E2E Payer',
    currencyId: other?.currencyId,
    countryCode: 'CA',
    isEnabled: true
  })
  const no = String(payer.customerNo)
  const pad = page.getByRole('dialog')
  const start = async (amount: string): Promise<void> => {
    await button('Payment on account').click()
    await page.keyboard.type(no)
    await expect(button('Choose this customer')).toBeEnabled()
    await page.keyboard.press('Enter')
    await expect(pad).toContainText('E2E Payer')
    await enter(amount)
    await expect(page.locator('[data-pos-due]')).toContainText(`$${amount}`)
  }
  // Given up: nothing is asked, there is nothing on it.
  await start('7.00')
  await page.keyboard.press('Escape')
  await expect(cart()).toContainText('Payment on account')
  await scan('PR0001')
  await expect(page.getByRole('status')).toContainText('Products go in another cart')
  await button(/^Void/).click()
  await expect(page.getByText('Scan a product to start.')).toBeVisible()

  await start('5.00')
  // An account is not paid by charging it.
  await expect(button(/^Cash$/)).toBeVisible()
  await expect(button('On account')).toHaveCount(0)
  await button(/^Cash$/).click()
  await page.keyboard.press('Enter')
  await expect(bar('Paid: Enter to complete')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(done()).toContainText('Payment complete')
  await expect(done()).toContainText('Account balance')
  await expect(done().locator('pre')).toContainText('Payment on account')
  await expect(button('Gift receipt')).toHaveCount(0)
  const heading = done().getByRole('heading', { name: /^Receipt/ })
  const paidNo = ((await heading.textContent()) ?? '').replace('Receipt', '').trim()
  await page.keyboard.press('Enter')
  // It is not a sale: there is none to undo.
  await scan(paidNo)
  await expect(button(new RegExp(paidNo)).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(button('Void the sale')).toBeDisabled()
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape')
  await expect(page.getByText('Scan a product to start.')).toBeVisible()
})

test('a sale without taxes, on a card, counted for someone else', async () => {
  const totals = page.locator('[data-pos-totals]')
  await scan('PR0001')
  await expect(line('PR0001')).toContainText('$')
  await expect(totals).toContainText('GST')
  await button(/^Tax exempt/).click()
  await expect(bar('Kind of exemption')).toBeFocused()
  await button(/^First Nations/).click()
  await expect(bar('Card number')).toBeFocused()
  // A walk-in: the server wants the number and whose card it is.
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toHaveCount(2)
  await expect(bar('Card number')).toBeFocused()
  await enter('1234567890')
  await expect(page.getByRole('alert')).toHaveCount(1)
  await enter('J. Tremblay')
  await expect(totals).toContainText('Tax exempt')
  await expect(totals).not.toContainText('GST')

  // Charged again, then taken off again.
  await button(/^Tax exempt/).click()
  await expect(bar('Card number')).toHaveValue('1234567890')
  await button('Charge the taxes').click()
  await expect(totals).toContainText('GST')
  await button(/^Tax exempt/).click()
  await button(/^Export/).click()
  // It has no number: whose it is comes first.
  await expect(bar('Name on the card')).toBeFocused()
  await enter('Vermont Lumber')
  await expect(totals).not.toContainText('GST')

  // The clerk opened it: a badge gives it to someone else.
  await expect(button(/^Salesperson/)).toContainText('E2E Clerk')
  await button(/^Salesperson/).click()
  await expect(bar('Name, staff ID or badge')).toBeFocused()
  await enter('NOBODY')
  await expect(page.getByRole('status')).toContainText('Nothing matches.')
  await enter(SUPERVISOR.no)
  await expect(button(/^Salesperson/)).toContainText('E2E Supervisor')

  await page.keyboard.press('F9')
  await button(/^Cash$/).click()
  await page.keyboard.press('Enter')
  await expect(bar('Paid: Enter to complete')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(done()).toContainText('Sale complete')
  const paper = done().locator('pre')
  await expect(paper).toContainText('Vermont Lumber')
  await expect(paper).toContainText('E2E Supervisor')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Scan a product to start.')).toBeVisible()
})

test('an exempt customer still pays on their account', async () => {
  const no = String(
    (await findOne(admin, '/masterdata/customers', 'name', 'E2E Account'))?.customerNo
  )
  await page.keyboard.press('F2')
  await page.keyboard.type(no)
  await expect(button('Choose this customer')).toBeEnabled()
  await page.keyboard.press('Enter')
  await expect(button('Change the customer')).toBeVisible()
  await page.keyboard.press('Enter')
  await button(/^Tax exempt/).click()
  await button(/^Export/).click()
  // Their own: no name is needed.
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-pos-totals]')).toContainText('Tax exempt')
  await button('Payment on account').click()
  await enter('3.00')
  await expect(page.locator('[data-pos-due]')).toContainText('$3.00')
  await page.keyboard.press('Escape')
  await button(/^Void/).click()
  await expect(page.getByText('Scan a product to start.')).toBeVisible()
})

/** Sets a product's price from today, as a price change approved at once. */
async function priceOf(productId: unknown, newPrice: string): Promise<void> {
  const { today } = (await call(admin, 'GET', '/auth/me')) as { today: string }
  const change = await call(admin, 'POST', '/pricing/price-changes', {
    effectiveDate: today,
    description: 'E2E',
    lines: [{ productId, newPrice }]
  })
  await call(admin, 'POST', `/pricing/price-changes/${String(change.id)}/approve`)
}

test('a price dropped since the sale: the difference is given back, no goods', async () => {
  const like = await findOne(admin, '/masterdata/products', 'productNo', 'PR0001')
  const product =
    (await findOne(admin, '/masterdata/products', 'productNo', 'E2EDROP1')) ??
    (await call(admin, 'POST', '/masterdata/products', {
      productNo: 'E2EDROP1',
      name: 'E2E price drop',
      type: 'SERVICE',
      unitAmount: '20.00',
      currencyId: like?.currencyId,
      unitOfMeasureId: like?.unitOfMeasureId,
      productCategoryId: like?.productCategoryId,
      isEnabled: true
    }))
  await priceOf(product.id, '20.00')
  await scan('2*E2EDROP1')
  await scan('PR0001')
  await expect(line('E2E price drop')).toContainText('$40.00')
  await expect(line('PR0001')).toContainText('$')
  await page.keyboard.press('F9')
  await button(/^Cash$/).click()
  await page.keyboard.press('Enter')
  await expect(bar('Paid: Enter to complete')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(done()).toContainText('Sale complete')
  const heading = done().getByRole('heading', { name: /^Receipt/ })
  const sold = ((await heading.textContent()) ?? '').replace('Receipt', '').trim()
  await page.keyboard.press('Enter')

  await priceOf(product.id, '15.00')
  await scan(sold)
  await expect(button(new RegExp(sold)).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await button('Price adjustment').click()
  await expect(bar('Scan or search the receipt')).toBeFocused()
  await expect(button(/^Adjust 0/)).toBeDisabled()
  await enter('PR0001')
  await enter('E2EDROP1')
  // One of them costs the same: said on its row, and nothing is adjusted.
  await button(/^Adjust 2/).click()
  const row = (no: string): ReturnType<Page['locator']> =>
    page.locator('main').getByRole('button', { name: new RegExp(no) })
  await expect(row('PR0001')).toContainText("isn't below")
  await expect(row('E2EDROP1')).toContainText('$15.00')
  await expect(row('E2EDROP1')).not.toContainText("isn't below")
  await row('PR0001').click()
  await button(/^Adjust 1/).click()
  await staff(SUPERVISOR, "Approver's staff ID")
  await expect(line('E2E price drop')).toContainText('-$10.00')
  await expect(cart()).toContainText('Price adjustments')
  // Its quantity is what the customer still has.
  await line('E2E price drop').click()
  await expect(button(/^Change the quantity/)).toBeDisabled()
  await page.keyboard.press('F9')
  await page.keyboard.press('F9')
  await button(/^Cash$/).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Refund' }).click()
  await expect(bar('Paid: Enter to complete')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(done()).toContainText('Refund complete')
  await expect(done().locator('pre')).toContainText('Price adjustment')
  await page.keyboard.press('Enter')
})

test('the price of an earlier day, for a reason, with an approval', async () => {
  await scan('PR0001')
  await line('PR0001').click()
  await button(/^Past price/).click()
  await expect(bar('Date of the price')).toBeFocused()
  await expect(button('Apply')).toBeDisabled()
  // Two days ago, by the arrows.
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await button('Quoted price').click()
  await page.keyboard.press('Enter')
  await staff(SUPERVISOR, "Approver's staff ID")
  await expect(line('PR0001')).toContainText('Price of')
  // A scan is at today's price: a line of its own.
  await scan('PR0001')
  await expect(cart().locator('> *', { hasText: 'PR0001' })).toHaveCount(2)
  await cart().locator('> *', { hasText: 'Price of' }).click()
  await button(/^Past price/).click()
  await button("Today's price").click()
  await expect(cart()).not.toContainText('Price of')
  for (const left of [1, 0]) {
    await line('PR0001').click()
    await button(/^Remove/).click()
    await expect(cart().locator('> *', { hasText: 'PR0001' })).toHaveCount(left)
  }
  await button(/^Void/).click()
  await expect(page.getByText('Scan a product to start.')).toBeVisible()
})

test('a paid out needs a supervisor; its slip and the movement show', async () => {
  await button('Drawer and reports').click()
  // The clerk reads the drawer's day, but may not pay in, drop nor read reports.
  await expect(page.getByText('Opening float')).toBeVisible()
  for (const name of [/^Paid in$/, /^Cash drop$/, /^X report/])
    await expect(button(name)).toHaveCount(0)
  await button(/^Paid out$/).click()
  await page.keyboard.type('5')
  await button(/^E2E_OUT$/).click()
  await page.keyboard.press('Enter')
  await staff(SUPERVISOR, "Approver's staff ID")
  await expect(page.getByText('Recorded.', { exact: true })).toBeVisible()
  await expect(button(/^-\s*Paid out/).first()).toContainText('$5.00')
  // No printer here: what the slip says.
  await expect(page.locator('pre')).toContainText('E2E_OUT')
  await page.keyboard.press('F9')
  await expect(bar('Scan or search')).toBeFocused()
})

test('a cart on hold is found again', async () => {
  await scan('PR0001')
  await expect(line('PR0001')).toContainText('$')
  await page.keyboard.press('F8')
  await expect(page.getByText('Scan a product to start.')).toBeVisible()
  await page.keyboard.press('F3')
  await expect(page.getByText('E2E Clerk').nth(1)).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(line('PR0001')).toContainText('$')
})

test('an answer lost on the network: the same scan goes again, and counts once', async () => {
  // The server does the work; the till never hears of it.
  await app!.evaluate(() => {
    const g = globalThis as unknown as { fetch: typeof fetch; realFetch?: typeof fetch }
    const real = g.fetch
    g.realFetch = real
    g.fetch = async (...args) => {
      await real(...args).catch(() => null)
      throw new TypeError('fetch failed')
    }
  })
  await scan('PR0002')
  await expect(page.locator('[data-pos-lost]')).toBeVisible()
  await app!.evaluate(() => {
    const g = globalThis as unknown as { fetch: typeof fetch; realFetch?: typeof fetch }
    if (g.realFetch) g.fetch = g.realFetch
  })
  await button('Try again').click()
  await expect(page.locator('[data-pos-lost]')).toHaveCount(0)
  await expect(line('PR0002')).toContainText('$')
  await expect(line('PR0002').locator('span').first()).toHaveText('1')
})

test('a return: one unit a scan, never more than was bought, cash given back', async () => {
  await switchTo(SUPERVISOR)
  // The cart the clerk left open is the register's.
  await expect(line('PR0002')).toContainText('$')
  await button(/^Void/).click()
  await button('Void the cart').click()
  await expect(page.getByText('Scan a product to start.')).toBeVisible()

  await scan(receiptNo)
  await expect(page.getByText(receiptNo).first()).toBeVisible()
  await page.keyboard.press('Enter')
  const back = page.getByRole('button', { name: /^Return \d/ })
  await expect(button(/PR0002/)).toBeVisible()
  await expect(back).toBeDisabled()
  await enter('NOTTHERE1')
  await expect(page.getByText('Not on this receipt: NOTTHERE1')).toBeVisible()
  await enter('PR0002')
  await enter('5*PR0002')
  await expect(page.getByText('2 left to return', { exact: false })).toBeVisible()
  await back.click()
  await expect(line('PR0002')).toContainText('-1')
  await page.keyboard.press('F9')
  await button(/^Cash$/).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Refund' }).click()
  await expect(bar('Paid: Enter to complete')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(done()).toContainText('Refund complete')
  await page.keyboard.press('Enter')
})

test('a sale made by mistake is undone: a supervisor agrees, refunded as it was paid', async () => {
  await switchTo(CLERK)
  await scan('PR0002')
  await expect(line('PR0002')).toContainText('$')
  await page.keyboard.press('F9')
  await button(/^Cash$/).click()
  await page.keyboard.press('Enter')
  await expect(bar('Paid: Enter to complete')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(done()).toContainText('Sale complete')
  const heading = done().getByRole('heading', { name: /^Receipt/ })
  const mistake = ((await heading.textContent()) ?? '').replace('Receipt', '').trim()
  await page.keyboard.press('Enter')

  const undo = async (no: string): Promise<void> => {
    await scan(no)
    await expect(button(new RegExp(no)).first()).toBeVisible()
    await page.keyboard.press('Enter')
    await button('Void the sale').click()
    await expect(button(/^Void the sale F9/)).toBeEnabled()
    // A scan by mistake undoes nothing.
    await enter('PR0002')
    await expect(page.getByText('Choose the reason, then F9.').first()).toBeVisible()
    await page.keyboard.press('F9')
  }
  // Some of the first one came back already: the server says no, and nothing is opened.
  await undo(receiptNo)
  await expect(page.getByRole('status')).toContainText('already brought back')
  await expect(bar("Approver's staff ID")).toHaveCount(0)
  for (let i = 0; i < 4; i++) await page.keyboard.press('Escape')
  await expect(page.getByText('Scan a product to start.')).toBeVisible()

  await undo(mistake)
  await staff(SUPERVISOR, "Approver's staff ID")
  await expect(line('PR0002')).toContainText('-1')
  // Nothing on it changes.
  await expect(button(/^Hold/)).toBeDisabled()
  await scan('PR0001')
  await expect(page.getByRole('status')).toContainText('Nothing else changes')
  await line('PR0002').click()
  await expect(button(/^Remove/)).toHaveCount(0)
  await page.keyboard.press('F9')
  await expect(page.getByText('Refund it the way the sale was paid.')).toBeVisible()
  await button(/^Cash$/).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Refund' }).click()
  await expect(bar('Paid: Enter to complete')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(done()).toContainText('Refund complete')
  await expect(done().locator('pre')).toContainText(mistake)
  await page.keyboard.press('Enter')
})

test('a return without a receipt: scanned, counted in the pad, approved once', async () => {
  await button(/^Return$/).click()
  await button('Return without a receipt').click()
  await expect(bar('Scan what comes back (2* for two)')).toBeFocused()
  await enter('NOTTHERE1')
  await expect(page.getByRole('status')).toContainText('Nothing matches.')
  await enter('PR0002')
  await enter('2*PR0002')
  await enter('PR0001')
  await button('Return (2)').click()
  const pad = page.getByRole('dialog')
  await expect(pad).toContainText('1 / 2 - PR0002')
  await expect(pad.getByRole('textbox')).toHaveValue('3')
  await page.keyboard.press('Enter')
  await expect(pad).toContainText('2 / 2 - PR0001')
  await page.keyboard.press('Enter')
  await staff(SUPERVISOR, "Approver's staff ID")
  await expect(line('PR0002')).toContainText('-3')
  await expect(line('PR0002')).toContainText('No receipt')
  await expect(line('PR0001')).toContainText('-1')
  await page.keyboard.press('F9')
  await button(/^Cash$/).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Refund' }).click()
  await expect(bar('Paid: Enter to complete')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(done()).toContainText('Refund complete')
  await page.keyboard.press('Enter')
  await switchTo(SUPERVISOR)
})

test('closing: a blind count, then the report', async () => {
  await button('Drawer and reports').click()
  await button(/^Paid in$/).click()
  await page.keyboard.type('5')
  await button(/^E2E_IN$/).click()
  await page.keyboard.press('Enter')
  await expect(button(/^\+\s*Paid in/).first()).toContainText('$5.00')
  await button(/^X report/).click()
  await expect(page.getByText('Tax exempt, before tax')).toBeVisible()
  await expect(page.getByText('Price adjustments')).toBeVisible()
  await expect(page.getByText('Payments on account')).toBeVisible()
  await expect(page.locator('pre')).toHaveCount(0)
  await button('Print').click()
  await expect(page.locator('pre')).toBeVisible()
  await page.keyboard.press('Enter')
  await button('Close the till').click()
  await button('Type the cash total instead').click()
  await enter('200')
  // Every other tender counted, one after the other, until the float is asked.
  while (!(await bar('Left in the drawer').count())) {
    await expect(page.getByText(/^Expected/)).toHaveCount(0)
    await enter('0')
  }
  await page.keyboard.type('100')
  await page.keyboard.press('F9')
  await expect(page.getByText(/Closing report \(Z\) - E2E-POS-\d+/)).toBeVisible()
  await expect(page.getByText(/^Expected/).first()).toBeVisible()
  // Printed by itself; no printer here, so as text.
  await expect(page.locator('pre')).toBeVisible()
  await page.keyboard.press('Enter')
  // The closed till, not the count again.
  await expect(button(/^Open the till/)).toBeVisible()
})
