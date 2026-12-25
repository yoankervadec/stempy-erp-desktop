import { describe, expect, it } from 'vitest'
import type { ApiRequest, ApiResponse } from '../../../src/shared/bridge'
import { ApiError } from '../api/client'
import { CartStore, linesWith, type Send } from './cartStore'
import {
  paymentLines,
  productLines,
  type Cart,
  type CartAnswer,
  type CartLine,
  type PaymentLine
} from './types'

const line = (id: number): CartLine => ({ id, lineKind: 'SALE', quantity: '1.0000' }) as CartLine
function answer(version: number, extra: Partial<CartAnswer> = {}, status = 'OPEN'): CartAnswer {
  const cart = { id: 7, version, status, lines: [line(1), line(2)] } as unknown as Cart
  return { cart, checkout: {} as CartAnswer['checkout'], warnings: [], ...extra }
}
const refusal = (status: number, code: string): ApiError =>
  new ApiError({ status, body: { code, title: code, status } } as ApiResponse)

/** Answers each request when told to, in order. */
function server(): {
  send: Send
  asked: ApiRequest[]
  next: (reply: CartAnswer | Error) => Promise<void>
} {
  const asked: ApiRequest[] = []
  const waiting: ((reply: CartAnswer | Error) => void)[] = []
  return {
    asked,
    send: <T>(request: ApiRequest) => {
      asked.push(request)
      return new Promise<T>((resolve, reject) =>
        waiting.push((r) => (r instanceof Error ? reject(r) : resolve(r as T)))
      )
    },
    next: async (reply) => {
      await new Promise((r) => setTimeout(r))
      const go = waiting.shift()
      if (!go) throw new Error('nothing was asked')
      go(reply)
      await new Promise((r) => setTimeout(r))
    }
  }
}

const body = (r: ApiRequest | undefined): Record<string, unknown> =>
  r?.body as Record<string, unknown>

describe('CartStore', () => {
  it('starts a cart on the first scan and sends the ones made meanwhile together', async () => {
    const s = server()
    const store = new CartStore(s.send)
    const scans = [store.scan('A', '1', 'Lamp'), store.scan('B', '2')]
    expect(store.getState().pending.map((p) => p.name ?? p.code)).toEqual(['Lamp', 'B'])
    await s.next(answer(0))
    expect(s.asked[0].path).toBe('/pos/carts')
    expect(body(s.asked[1])).toEqual({
      scans: [
        { code: 'A', quantity: '1' },
        { code: 'B', quantity: '2' }
      ]
    })
    expect(s.asked[1].headers?.['Idempotency-Key']).toBeTruthy()
    const third = store.scan('C', '1')
    await s.next(
      answer(1, {
        rejected: [{ field: 'scans[1].code', code: 'UNKNOWN_CODE', message: 'no such code' }]
      })
    )
    // B stays in sight, marked; C is still on its way.
    expect(store.getState().rejected).toMatchObject([{ code: 'B', message: 'no such code' }])
    expect(store.getState().pending.map((p) => p.code)).toEqual(['C'])
    expect(body(s.asked[2])).toEqual({ scans: [{ code: 'C', quantity: '1' }] })
    await s.next(answer(2))
    await Promise.all([...scans, third])
    expect(s.asked).toHaveLength(3)
    expect(store.getState()).toMatchObject({ pending: [], busy: false })
  })

  it('sends each change on the version the one before answered', async () => {
    const s = server()
    const store = new CartStore(s.send)
    const loaded = store.reload()
    await s.next(answer(3))
    await loaded
    const first = store.patchLine(1, { quantity: '5' })
    const second = store.patchLine(2, null, { employeeNo: '9', pin: '1' })
    await s.next(answer(4))
    await s.next(answer(5))
    await Promise.all([first, second])
    expect(body(s.asked[1])).toEqual({ version: 3, lines: [{ id: 1, quantity: '5' }, { id: 2 }] })
    expect(body(s.asked[2])).toEqual({
      version: 4,
      lines: [{ id: 1 }],
      approval: { employeeNo: '9', pin: '1' }
    })
  })

  it('reads the cart again when it moved, and still says so', async () => {
    const s = server()
    const store = new CartStore(s.send)
    const loaded = store.reload()
    await s.next(answer(3))
    await loaded
    const change = store.patch({ note: 'x' })
    const refused = expect(change).rejects.toMatchObject({ status: 409 })
    await s.next(refusal(409, 'VERSION_CONFLICT'))
    expect(s.asked[2].path).toBe('/pos/carts/current')
    await s.next(answer(9))
    await refused
    expect(store.getState().cart?.version).toBe(9)
  })

  it('a refusal does not stop what follows, and a completed cart leaves the register', async () => {
    const s = server()
    const store = new CartStore(s.send)
    const loaded = store.reload()
    await s.next(answer(0))
    await loaded
    const scan = store.scan('A', '1')
    const complete = store.post('complete', {}, { versioned: true, key: 'k' })
    const refused = expect(scan).rejects.toMatchObject({ code: 'CART_HAS_PAYMENTS' })
    await s.next(refusal(409, 'CART_HAS_PAYMENTS'))
    await refused
    expect(store.getState()).toMatchObject({
      pending: [],
      rejected: [{ code: 'A', message: 'CART_HAS_PAYMENTS' }]
    })
    await s.next(answer(1, {}, 'COMPLETED'))
    expect((await complete).cart.status).toBe('COMPLETED')
    expect(s.asked[2]).toMatchObject({ body: { version: 0 }, headers: { 'Idempotency-Key': 'k' } })
    // The next customer does not see it.
    expect(store.getState()).toMatchObject({ cart: null, rejected: [] })
  })

  it('adds what an approval allows, the scans refused for want of one', async () => {
    const s = server()
    const store = new CartStore(s.send)
    const loaded = store.reload()
    await s.next(answer(0))
    await loaded
    const scan = store.scan('A', '1')
    const refused = expect(scan).rejects.toMatchObject({ code: 'APPROVAL_REQUIRED' })
    await s.next(refusal(422, 'APPROVAL_REQUIRED'))
    await refused
    expect(store.getState().rejected).toMatchObject([{ code: 'A', approvable: true }])
    // A wrong PIN: it stays, to ask again.
    const approval = { employeeNo: '9', pin: '1' }
    const wrong = expect(store.approveScans(approval)).rejects.toMatchObject({ status: 422 })
    await s.next(refusal(422, 'INVALID_APPROVAL'))
    await wrong
    expect(store.getState().rejected).toHaveLength(1)
    const approved = store.approveScans(approval)
    await s.next(answer(1))
    await approved
    expect(body(s.asked.at(-1))).toEqual({ scans: [{ code: 'A', quantity: '1' }], approval })
    expect(store.getState().rejected).toEqual([])
  })

  it('asks after a card on the terminal without holding the till, until it is known', async () => {
    const s = server()
    const store = new CartStore(s.send)
    const paid = (status: string): Partial<CartAnswer> => ({
      checkout: { payments: [{ id: 5, status }] } as unknown as CartAnswer['checkout']
    })
    const loaded = store.reload()
    await s.next(answer(0, paid('PENDING')))
    await loaded
    const asked = store.readPayment(5)
    expect(store.getState().busy).toBe(false)
    await s.next(answer(0, paid('PENDING')))
    await asked
    expect(s.asked[1]).toMatchObject({ method: 'GET', path: '/pos/carts/7/payments/5' })
    // Called off too late: the cart is read again, and what was asked meanwhile is not sent.
    const cancel = store.post('payments/5/cancel')
    const late = expect(cancel).rejects.toMatchObject({ code: 'PAYMENT_NOT_PENDING' })
    const again = store.readPayment(5)
    await s.next(refusal(409, 'PAYMENT_NOT_PENDING'))
    await s.next(answer(0, paid('APPROVED')))
    await Promise.all([late, again])
    expect(s.asked).toHaveLength(4)
    expect(store.getState().checkout?.payments[0].status).toBe('APPROVED')
  })

  it('has no cart when the register has none open', async () => {
    const s = server()
    const store = new CartStore(s.send)
    const loaded = store.reload()
    await s.next(refusal(404, 'NO_OPEN_CART'))
    await loaded
    expect(store.getState().cart).toBeNull()
  })
})

it('a PATCH names every line kept', () => {
  expect(linesWith(answer(0).cart, 2, { unitPrice: '3' })).toEqual([
    { id: 1 },
    { id: 2, unitPrice: '3' }
  ])
})

describe('payments among the lines', () => {
  const paid = (id: number, paymentStatus: string): PaymentLine =>
    ({ id, lineKind: 'PAYMENT', paymentStatus }) as PaymentLine
  const { cart } = answer(0)
  cart.lines?.push(paid(5, 'VOIDED'), paid(6, 'APPROVED'), paid(7, 'DECLINED'), paid(8, 'PENDING'))

  it('are no product, and only those that count show', () => {
    expect(productLines(cart).map((x) => x.id)).toEqual([1, 2])
    expect(paymentLines(cart).map((x) => x.id)).toEqual([6, 8])
  })

  it('are left out of a PATCH: the server keeps them', () => {
    expect(linesWith(cart, 1, null)).toEqual([{ id: 2 }])
  })

  it('and products are absent from a finished cart', () => {
    const finished = { ...cart, status: 'COMPLETED', lines: undefined } as Cart
    expect([productLines(finished), paymentLines(finished)]).toEqual([[], []])
  })

  it('an empty cart gives way to a held one, whatever payment was voided on it', async () => {
    const s = server()
    const store = new CartStore(s.send)
    const loaded = store.reload()
    const empty = answer(0)
    empty.cart.lines = [paid(5, 'VOIDED')]
    await s.next(empty)
    await loaded
    const resumed = store.resume(9)
    const voided = answer(1, {}, 'VOIDED')
    delete voided.cart.lines
    await s.next(voided)
    await s.next(answer(4))
    await resumed
    expect(s.asked.slice(1).map((r) => r.path)).toEqual([
      '/pos/carts/7/void',
      '/pos/carts/9/resume'
    ])
    expect(store.getState().cart?.version).toBe(4)
  })
})

describe('a post-void', () => {
  const undoing = (receiptId: number): CartAnswer => {
    const a = answer(0)
    return { ...a, cart: { ...a.cart, postVoidOfId: receiptId } }
  }

  it('opens the cart of what comes back, an empty one giving way', async () => {
    const s = server()
    const store = new CartStore(s.send)
    const loaded = store.reload()
    const empty = answer(1)
    await s.next({ ...empty, cart: { ...empty.cart, lines: [] } })
    await loaded
    const undone = store.postVoid(12, 'ERR', { employeeNo: '9', pin: '1' })
    await s.next(answer(2, {}, 'VOIDED'))
    await s.next(undoing(12))
    await undone
    expect(s.asked[1].path).toBe('/pos/carts/7/void')
    expect(s.asked[2]).toMatchObject({
      path: '/pos/receipts/12/post-void',
      body: { reasonCode: 'ERR', approval: { employeeNo: '9', pin: '1' } }
    })
    expect(store.getState().cart?.postVoidOfId).toBe(12)
  })

  it('takes the cart an earlier try opened, never another one', async () => {
    const s = server()
    const store = new CartStore(s.send)
    const undone = store.postVoid(12, 'ERR')
    await s.next(refusal(409, 'CART_ALREADY_OPEN'))
    await s.next(undoing(12))
    await undone
    const other = new CartStore(s.send)
    const refused = expect(other.postVoid(13, 'ERR')).rejects.toMatchObject({ status: 409 })
    await s.next(refusal(409, 'CART_ALREADY_OPEN'))
    await s.next(undoing(12))
    await refused
  })
})
