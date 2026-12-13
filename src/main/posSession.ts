import type { ApiResponse, PosSessionInfo } from '../shared/bridge'
import type { ServerHeaders } from './http'

/**
 * The POS session's rules that need no Electron (session.ts holds the state):
 * which token a request goes with, and what a 401 ends. API_GUIDE 13i.
 */

/** A session's token and the company it acts in. */
export interface TokenOf {
  token: string
  companyId: number | null
}

/** The session a request was sent with: what its 401 ends. */
export type Via = 'account' | 'pos'

/**
 * The headers a signed-in request goes with. `pos: true` takes the POS session's
 * token, with that session's company and its device key (the server refuses
 * another company, and the POS without the key); otherwise the account's.
 * Null: no session of that kind, so nothing is sent.
 */
export function credentialsFor(
  pos: boolean | undefined,
  account: TokenOf | null,
  posSession: TokenOf | null,
  deviceKeyFor: (companyId: number | null) => string | undefined
): { via: Via; headers: ServerHeaders } | null {
  // A POS session runs under the account's: none without it.
  if (!account) return null
  const chosen = pos === true ? posSession : account
  if (!chosen) return null
  const { token, companyId } = chosen
  return {
    via: pos === true ? 'pos' : 'account',
    headers: { token, companyId, deviceKey: deviceKeyFor(companyId) }
  }
}

/**
 * What a response ends: a 401 on a POS-token request ends the POS session only
 * (back to the PIN prompt); one on an account request ends the account session.
 */
export function endedBy(response: ApiResponse, via: Via): Via | null {
  return response.status === 401 ? via : null
}

function codeOf(response: ApiResponse): unknown {
  return (response.body as { code?: unknown } | null)?.code
}

/**
 * POST /pos/sign-in goes with the account token: its 401 INVALID_CREDENTIALS is
 * the staff ID or PIN refused, any other 401 the account session's end.
 */
export function signInEndsAccount(response: ApiResponse): boolean {
  return response.status === 401 && codeOf(response) !== 'INVALID_CREDENTIALS'
}

/**
 * GET /pos/session at launch, with a kept POS token: 401 (ended) or 404
 * NO_POS_SESSION means it is of no use any more; anything else (offline, a 5xx,
 * 403 DEVICE_NOT_PAIRED) keeps it for the next try.
 */
export function keptPosIsGone(response: ApiResponse): boolean {
  return (
    response.status === 401 || (response.status === 404 && codeOf(response) === 'NO_POS_SESSION')
  )
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function isRef(v: unknown): v is { id: number; code: string } {
  return isObject(v) && typeof v.id === 'number' && typeof v.code === 'string'
}

/** Whether a body is POST /pos/sign-in's or GET /pos/session's. */
export function isPosBody(body: unknown): boolean {
  if (!isObject(body)) return false
  const e = body.employee
  return (
    typeof body.companyId === 'number' &&
    isObject(e) &&
    typeof e.id === 'number' &&
    typeof e.employeeNo === 'string' &&
    isRef(body.workstation) &&
    isRef(body.store)
  )
}

/** What the renderer sees of a POS session: the known keys only, never the token. */
export function posInfoFrom(body: Record<string, unknown>): PosSessionInfo {
  const e = body.employee as Record<string, unknown>
  const role = isRef(e.posRole) ? (e.posRole as { id: number; code: string; name?: unknown }) : null
  const w = body.workstation as { id: number; code: string }
  const s = body.store as { id: number; code: string; name?: unknown }
  return {
    expiresAt: typeof body.expiresAt === 'string' ? body.expiresAt : '',
    idleTimeoutSeconds: typeof body.idleTimeoutSeconds === 'number' ? body.idleTimeoutSeconds : 0,
    employee: {
      id: e.id as number,
      employeeNo: e.employeeNo as string,
      name: typeof e.name === 'string' ? e.name : (e.employeeNo as string),
      posRole: role && {
        id: role.id,
        code: role.code,
        name: typeof role.name === 'string' ? role.name : role.code
      }
    },
    workstation: { id: w.id, code: w.code },
    store: { id: s.id, code: s.code, name: typeof s.name === 'string' ? s.name : s.code },
    companyId: body.companyId as number
  }
}

/** Past the idle timeout, so the check finds the session ended, not kept alive by itself. */
const IDLE_CHECK_MARGIN_SECONDS = 30

/**
 * When to ask the server whether the POS session is still open, after its last
 * use: just past its idle timeout (the server ends it then; nothing else tells
 * the till). Null: the timeout is not known, no check.
 */
export function idleCheckDelayMs(info: PosSessionInfo): number | null {
  const seconds = info.idleTimeoutSeconds
  if (!Number.isFinite(seconds) || seconds <= 0) return null
  return (seconds + IDLE_CHECK_MARGIN_SECONDS) * 1000
}

/**
 * Whether a request that succeeded may have changed this computer's workstation
 * (its store, enabled, paired): a write under /devices/workstations (a save, an
 * action such as unpair, a bulk action). Pairing is not one: it reads the row it
 * answers, with the key it is given.
 */
export function changesWorkstations(method: string, path: string, status: number): boolean {
  return (
    method !== 'GET' &&
    status >= 200 &&
    status < 300 &&
    /^\/devices\/workstations(\/|$|\?)/.test(path) &&
    !/\/pair$/.test(path)
  )
}
