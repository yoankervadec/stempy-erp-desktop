import type { ApiRequest } from '../../../src/shared/bridge'
import type { FieldError } from '../api/types'
import { productLines, type Approval, type Cart, type CartAnswer, type Checkout } from './types'
import { hasCode, once, messageOf, wantsApproval } from './wire'

/** A scan not yet answered: shown at once, without a price. */
export interface PendingScan {
  key: string
  code: string
  quantity: string
  /** The product's name, when the catalog knows the code. */
  name?: string
}

/** A scan the server refused: it stays on screen until it is put away. */
export interface RejectedScan extends PendingScan {
  message: string
  /** A supervisor's approval may add it. */
  approvable?: boolean
}

export interface CartState {
  /** null: this register has no open cart; the next scan starts one. */
  cart: Cart | null
  checkout: Checkout | null
  warnings: FieldError[]
  pending: PendingScan[]
  rejected: RejectedScan[]
  /** A write is on its way. */
  busy: boolean
}

export type Send = <T>(request: ApiRequest) => Promise<T>

const NONE: Pick<CartState, 'cart' | 'checkout' | 'warnings'> = {
  cart: null,
  checkout: null,
  warnings: []
}
/** The server's limit per call. */
const MAX_SCANS = 100
/** The cart is not (any more) what this till thinks it is. */
const STALE = [
  'VERSION_CONFLICT',
  'CART_NOT_OPEN',
  'CART_OF_ANOTHER_REGISTER',
  'NOT_FOUND',
  'PAYMENT_PENDING',
  'PAYMENT_NOT_PENDING'
]

/**
 * The register's open cart, which lives on the server (API_GUIDE 13l, 13m): this
 * holds its last answer and sends the changes one after the other, each on the
 * version the one before answered. Scans made while a write is on its way leave
 * together in the next one. Nothing is priced or totalled here.
 */
export class CartStore {
  private state: CartState = { ...NONE, pending: [], rejected: [], busy: false }
  private listeners = new Set<() => void>()
  private tail: Promise<unknown> = Promise.resolve()
  private running = 0

  constructor(private readonly send: Send) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  readonly getState = (): CartState => this.state

  private set(change: Partial<CartState>): void {
    this.state = { ...this.state, ...change }
    this.listeners.forEach((l) => l())
  }

  private accept({ cart, checkout, warnings }: CartAnswer): void {
    // What was refused stays in sight until put away, or until its cart is gone.
    this.set(cart.status === 'OPEN' ? { cart, checkout, warnings } : { ...NONE, rejected: [] })
  }

  /** One at a time, in the order asked; `quiet`: nothing on screen waits for it. */
  private queue<T>(job: () => Promise<T>, quiet = false): Promise<T> {
    if (!quiet) {
      this.running++
      this.set({ busy: true })
    }
    const run = this.tail.then(job).finally(() => {
      if (quiet) return
      this.running--
      if (this.running === 0) this.set({ busy: false })
    })
    this.tail = run.catch(() => undefined)
    return run
  }

  private async read(): Promise<void> {
    try {
      this.accept(await this.send<CartAnswer>({ method: 'GET', path: '/pos/carts/current' }))
    } catch (e) {
      if (!hasCode(e, 'NO_OPEN_CART', 'NO_OPEN_SESSION')) throw e
      this.set(NONE)
    }
  }

  reload(): Promise<void> {
    return this.queue(() => this.read())
  }

  /** The open cart, started if there is none. */
  private async opened(body: Record<string, unknown> = {}): Promise<Cart> {
    if (!this.state.cart) {
      try {
        this.accept(await this.send<CartAnswer>({ method: 'POST', path: '/pos/carts', body }))
      } catch (e) {
        // Started by an earlier try whose answer was lost.
        if (!hasCode(e, 'CART_ALREADY_OPEN')) throw e
        await this.read()
      }
    }
    if (!this.state.cart) throw new Error('The register has no open cart')
    return this.state.cart
  }

  /** A write on the open cart; when the cart moved meanwhile, it is read again. */
  private async write(request: (cart: Cart) => ApiRequest): Promise<CartAnswer> {
    const cart = await this.opened()
    try {
      const answer = await this.send<CartAnswer>(request(cart))
      this.accept(answer)
      return answer
    } catch (e) {
      if (hasCode(e, ...STALE)) await this.read()
      throw e
    }
  }

  /** A route under the cart. */
  post(
    route: string,
    body: Record<string, unknown> = {},
    {
      approval,
      key,
      versioned
    }: {
      approval?: Approval
      /** The same for every try, so it is done once. */
      key?: string
      /** Refused when the cart is no longer the one on screen. */
      versioned?: boolean
    } = {}
  ): Promise<CartAnswer> {
    return this.queue(() =>
      this.write((cart) => {
        const request: ApiRequest = {
          method: 'POST',
          path: `/pos/carts/${cart.id}/${route}`,
          body: {
            ...body,
            ...(versioned && { version: cart.version }),
            ...(approval && { approval })
          }
        }
        return key ? once(request, key) : request
      })
    )
  }

  /** Asks what became of a payment on the terminal, unless it is known by now. */
  readPayment(id: number): Promise<void> {
    return this.queue(async () => {
      const { cart, checkout } = this.state
      const waiting = checkout?.payments.some((p) => p.id === id && p.status === 'PENDING')
      if (!cart || !waiting) return
      await this.write(() => ({ method: 'GET', path: `/pos/carts/${cart.id}/payments/${id}` }))
    }, true)
  }

  /** Changes the cart; `change` sees it as it is when its turn comes. */
  patch(
    change: Record<string, unknown> | ((cart: Cart) => Record<string, unknown>),
    approval?: Approval
  ): Promise<CartAnswer> {
    return this.queue(() =>
      this.write((cart) => ({
        method: 'PATCH',
        path: `/pos/carts/${cart.id}`,
        body: {
          ...(typeof change === 'function' ? change(cart) : change),
          version: cart.version,
          ...(approval && { approval })
        }
      }))
    )
  }

  /** Changes one line; null removes it. */
  patchLine(
    id: number,
    change: Record<string, unknown> | null,
    approval?: Approval
  ): Promise<CartAnswer> {
    return this.patch((cart) => ({ lines: linesWith(cart, id, change) }), approval)
  }

  /** Another cart takes this register's place: a suspended one. An empty one gives way. */
  resume(id: number, approval?: Approval): Promise<void> {
    return this.queue(async () => {
      await this.giveWay()
      this.accept(
        await this.send<CartAnswer>({
          method: 'POST',
          path: `/pos/carts/${id}/resume`,
          ...(approval && { body: { approval } })
        })
      )
    })
  }

  /** An open cart with nothing on it leaves the register to another one. */
  private async giveWay(): Promise<void> {
    const open = this.state.cart
    if (open && productLines(open).length === 0) {
      await this.write((cart) => ({ method: 'POST', path: `/pos/carts/${cart.id}/void` }))
    }
  }

  /** Undoes a receipt (API_GUIDE 13q): the register's cart brings all of it back, to refund. */
  postVoid(receiptId: number, reasonCode: string, approval?: Approval): Promise<void> {
    return this.queue(async () => {
      await this.giveWay()
      try {
        this.accept(
          await this.send<CartAnswer>({
            method: 'POST',
            path: `/pos/receipts/${receiptId}/post-void`,
            body: { reasonCode, ...(approval && { approval }) }
          })
        )
      } catch (e) {
        if (!hasCode(e, 'CART_ALREADY_OPEN')) throw e
        await this.read()
        // Opened by an earlier try whose answer was lost: it is the one asked for.
        if (this.state.cart?.postVoidOfId !== receiptId) throw e
      }
    })
  }

  scan(code: string, quantity: string, name?: string): Promise<void> {
    this.set({
      pending: [...this.state.pending, { key: crypto.randomUUID(), code, quantity, name }]
    })
    return this.queue(() => this.flush())
  }

  private async flush(): Promise<void> {
    // The scans before this one may have taken it with them.
    const batch = this.state.pending.slice(0, MAX_SCANS)
    if (batch.length === 0) return
    const leave = (): PendingScan[] => this.state.pending.filter((p) => !batch.includes(p))
    try {
      const refused = await this.sendScans(batch)
      this.set({ pending: leave(), rejected: [...this.state.rejected, ...refused] })
    } catch (e) {
      // None was added: they stay in sight too, or goods could leave without being sold.
      const message = messageOf(e)
      const approvable = wantsApproval(e)
      const refused = batch.map((scan) => ({ ...scan, message, approvable }))
      this.set({ pending: leave(), rejected: [...this.state.rejected, ...refused] })
      throw e
    }
  }

  /** Adds the scans, once; answers the ones the server left out. */
  private async sendScans(batch: PendingScan[], approval?: Approval): Promise<RejectedScan[]> {
    const { rejected = [] } = await this.write((cart) =>
      once(
        {
          method: 'POST',
          path: `/pos/carts/${cart.id}/scans`,
          body: {
            scans: batch.map(({ code, quantity }) => ({ code, quantity })),
            ...(approval && { approval })
          }
        },
        batch[0].key
      )
    )
    return rejected.flatMap((r) => {
      const scan = batch[Number(/^scans\[(\d+)\]/.exec(r.field)?.[1])]
      const { key, code, quantity, name } = scan ?? {}
      return scan ? [{ key, code, quantity, name, message: r.message } as RejectedScan] : []
    })
  }

  /** The scans refused for want of an approval, sent again with one. */
  approveScans(approval: Approval): Promise<void> {
    return this.queue(async () => {
      const batch = this.state.rejected.filter((r) => r.approvable).slice(0, MAX_SCANS)
      if (batch.length === 0) return
      const refused = await this.sendScans(batch, approval)
      const others = this.state.rejected.filter((r) => !batch.includes(r))
      this.set({ rejected: [...others, ...refused] })
    })
  }

  /** Puts a refused scan away. */
  dismiss(key: string): void {
    this.set({ rejected: this.state.rejected.filter((r) => r.key !== key) })
  }
}

/**
 * The lines of a PATCH, which is the whole list: `{id}` keeps one as it is, one
 * left out is removed (API_GUIDE 13l). The payments stay without being named.
 */
export function linesWith(
  cart: Cart,
  id: number,
  change: Record<string, unknown> | null
): Record<string, unknown>[] {
  return productLines(cart).flatMap((x) =>
    x.id !== id ? [{ id: x.id }] : change ? [{ id, ...change }] : []
  )
}
