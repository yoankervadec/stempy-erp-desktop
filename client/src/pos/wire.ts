import type { ApiRequest, ApiResponse, PrintResult } from '../../../src/shared/bridge'
import { ApiError } from '../api/client'

/**
 * Every call of the till goes through here, with the POS session's token.
 *
 * The till is always online: when the server cannot be reached the call neither
 * fails nor queues, the whole screen is blocked (ConnectionLost) until the same
 * request, with the same Idempotency-Key, gets an answer.
 */
type Listener = () => void

class Connection {
  private waiting: Listener[] = []
  private listeners = new Set<Listener>()

  readonly isLost = (): boolean => this.waiting.length > 0

  readonly subscribe = (listener: Listener): Listener => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Resolves when the cashier (or the timer) tries again. */
  lost(): Promise<void> {
    return new Promise((resolve) => {
      this.waiting.push(resolve)
      this.tell()
    })
  }

  readonly retry = (): void => {
    const all = this.waiting
    this.waiting = []
    this.tell()
    all.forEach((go) => go())
  }

  private tell(): void {
    this.listeners.forEach((l) => l())
  }
}

export const connection = new Connection()

/** A request that writes once however often it is sent. */
export function once(request: ApiRequest, key: string = crypto.randomUUID()): ApiRequest {
  return { ...request, headers: { ...request.headers, 'Idempotency-Key': key } }
}

async function answered<T>(send: () => Promise<T>, of: (answer: T) => ApiResponse): Promise<T> {
  for (;;) {
    const answer = await send()
    const { status } = of(answer)
    if (status !== 0) {
      // 304: only when asked with an ETag (posFresh).
      if ((status >= 200 && status < 300) || status === 304) return answer
      throw new ApiError(of(answer))
    }
    await connection.lost()
  }
}

/** The call's body; an ApiError when the server refused it. */
export async function posCall<T>(request: ApiRequest): Promise<T> {
  const response = await answered(
    () => window.stempy.api.request({ ...request, pos: true }),
    (r) => r
  )
  return response.body as T
}

/** A GET kept with its ETag: null when what is kept is still right. */
export async function posFresh<T>(
  path: string,
  etag: string | null | undefined
): Promise<{ body: T; etag: string | null } | null> {
  const headers = etag ? { 'If-None-Match': etag } : undefined
  const response = await answered(
    () => window.stempy.api.request({ method: 'GET', path, headers, pos: true }),
    (r) => r
  )
  return response.status === 304 ? null : { body: response.body as T, etag: response.etag }
}

/** The same for a print route: the main process also hands it to the printer. */
export function posPrint(request: ApiRequest): Promise<PrintResult> {
  return answered(
    () => window.stempy.printer.print({ ...request, pos: true }),
    (r) => r.response
  )
}

/** Refusals someone else's staff ID and PIN lift (API_GUIDE 13m, 13o, 13p, 13s). */
const APPROVABLE = [
  'APPROVAL_REQUIRED',
  'CHEQUE_LIMIT_EXCEEDED',
  'CREDIT_LIMIT_EXCEEDED',
  'NO_CREDIT_ACCOUNT',
  'ACCOUNT_FIRST'
]
/** The approver was refused, not what they were asked for. */
const REFUSED_APPROVER = ['INVALID_APPROVAL', 'APPROVER_LIMIT_EXCEEDED']

export function codesOf(error: unknown): string[] {
  if (!(error instanceof ApiError)) return []
  return [error.code, ...(error.problem.errors ?? []).map((e) => e.code)]
}

export const hasCode = (error: unknown, ...codes: string[]): boolean =>
  codesOf(error).some((c) => codes.includes(c))

/**
 * What the server said of each line it refused to add, by its place among those sent:
 * they come after the `before` lines of the cart.
 */
export function refusedLines(error: unknown, before: number): Record<number, string> {
  if (!(error instanceof ApiError)) return {}
  return Object.fromEntries(
    (error.problem.errors ?? []).flatMap((e) => {
      const at = Number(/^lines\[(\d+)\]/.exec(e.field)?.[1] ?? -1) - before
      return at >= 0 ? [[at, e.message]] : []
    })
  )
}

/** Whether sending it again with an approval may do. */
export const wantsApproval = (error: unknown): boolean =>
  hasCode(error, 'PERMISSION_DENIED', ...APPROVABLE)

export const isApproverRefused = (error: unknown): boolean =>
  hasCode(error, 'LOGIN_RATE_LIMITED', ...REFUSED_APPROVER)

/**
 * What the server said, as one line for the cashier: its field messages, else its
 * detail. `approval` first: with a refused approver the limits are repeated beside it.
 */
export function messageOf(error: unknown): string {
  if (!(error instanceof ApiError)) return error instanceof Error ? error.message : String(error)
  const { errors, detail, title } = error.problem
  if (errors?.length) {
    const approver = errors.filter((e) => REFUSED_APPROVER.includes(e.code))
    return [...new Set((approver.length ? approver : errors).map((e) => e.message))].join(' ')
  }
  return detail || title
}
