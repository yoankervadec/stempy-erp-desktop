import { describe, expect, it, vi } from 'vitest'
import type { ApiResponse } from '../shared/bridge'
import { headersFor } from './http'
import {
  changesWorkstations,
  credentialsFor,
  endedBy,
  idleCheckDelayMs,
  isPosBody,
  keptPosIsGone,
  posInfoFrom,
  signInEndsAccount
} from './posSession'

// http.ts reads the server's address and logs: neither is needed for headers.
vi.mock('./server', () => ({ serverUrl: () => 'https://lcs.example.com' }))
vi.mock('./log', () => ({ logRequest: () => {} }))

const ACCOUNT = { token: 'account-token', companyId: 2 }
const POS = { token: 'pos-token', companyId: 2 }
const keys = (companyId: number | null): string | undefined =>
  companyId === 2 ? 'device-key-2' : undefined

function answer(status: number, code?: string): ApiResponse {
  return {
    status,
    requestId: 'r',
    etag: null,
    location: null,
    idempotentReplayed: false,
    body: code ? { status, title: 't', code } : null
  }
}

const SIGN_IN = {
  token: 'Zx8',
  expiresAt: '2026-12-19T15:00:00Z',
  idleTimeoutSeconds: 1800,
  employee: {
    id: 4,
    employeeNo: 'C-1',
    name: 'Chloe',
    posRole: { id: 2, code: 'CASHIER', name: 'Cashier' }
  },
  workstation: { id: 7, code: 'POS-01' },
  store: { id: 3, code: 'MTL', name: 'Montreal' },
  companyId: 2,
  later: 'a key the client does not know'
}

describe('the token a request goes with', () => {
  it("is the account's by default, with its company and device key", () => {
    const chosen = credentialsFor(undefined, ACCOUNT, POS, keys)
    expect(chosen).toEqual({
      via: 'account',
      headers: { token: 'account-token', companyId: 2, deviceKey: 'device-key-2' }
    })
  })

  it("is the POS session's with pos: true, sent with X-Device-Key and its company", () => {
    const chosen = credentialsFor(true, ACCOUNT, POS, keys)!
    expect(chosen.via).toBe('pos')
    const headers = headersFor({ method: 'GET', path: '/pos/session' }, chosen.headers, 'id', '*/*')
    expect(headers).toMatchObject({
      Authorization: 'Bearer pos-token',
      'X-Company-Id': '2',
      'X-Device-Key': 'device-key-2'
    })
  })

  it('is none without a POS session, or without the account session it runs under', () => {
    expect(credentialsFor(true, ACCOUNT, null, keys)).toBeNull()
    expect(credentialsFor(true, null, POS, keys)).toBeNull()
    expect(credentialsFor(false, null, null, keys)).toBeNull()
  })

  it("never falls back to the account's token for a POS request", () => {
    expect(credentialsFor(true, ACCOUNT, null, keys)?.headers.token).toBeUndefined()
  })
})

describe('what a 401 ends', () => {
  it('on a POS request: the POS session only', () => {
    expect(endedBy(answer(401, 'SESSION_INVALID'), 'pos')).toBe('pos')
  })

  it('on an account request: the account session', () => {
    expect(endedBy(answer(401, 'SESSION_INVALID'), 'account')).toBe('account')
  })

  it('nothing otherwise, not even 403 DEVICE_NOT_PAIRED (the session stays)', () => {
    expect(endedBy(answer(403, 'DEVICE_NOT_PAIRED'), 'pos')).toBeNull()
    expect(endedBy(answer(200), 'pos')).toBeNull()
  })

  it('on the sign-in: INVALID_CREDENTIALS refuses the PIN, another 401 ends the account', () => {
    expect(signInEndsAccount(answer(401, 'INVALID_CREDENTIALS'))).toBe(false)
    expect(signInEndsAccount(answer(429, 'LOGIN_RATE_LIMITED'))).toBe(false)
    expect(signInEndsAccount(answer(403, 'STORE_MISMATCH'))).toBe(false)
    expect(signInEndsAccount(answer(401, 'SESSION_INVALID'))).toBe(true)
    expect(signInEndsAccount(answer(401, 'UNAUTHENTICATED'))).toBe(true)
  })

  it('a kept POS token is gone on 401 or 404 NO_POS_SESSION, kept otherwise', () => {
    expect(keptPosIsGone(answer(401, 'SESSION_INVALID'))).toBe(true)
    expect(keptPosIsGone(answer(404, 'NO_POS_SESSION'))).toBe(true)
    expect(keptPosIsGone(answer(0))).toBe(false)
    expect(keptPosIsGone(answer(403, 'DEVICE_NOT_PAIRED'))).toBe(false)
    expect(keptPosIsGone(answer(404, 'NOT_FOUND'))).toBe(false)
  })
})

describe('the POS session the renderer sees', () => {
  it('is the answer without its token, nor keys the client does not know', () => {
    expect(isPosBody(SIGN_IN)).toBe(true)
    const info = posInfoFrom(SIGN_IN)
    expect(info).not.toHaveProperty('token')
    expect(info).not.toHaveProperty('later')
    expect(info).toEqual({
      expiresAt: '2026-12-19T15:00:00Z',
      idleTimeoutSeconds: 1800,
      employee: {
        id: 4,
        employeeNo: 'C-1',
        name: 'Chloe',
        posRole: { id: 2, code: 'CASHIER', name: 'Cashier' }
      },
      workstation: { id: 7, code: 'POS-01' },
      store: { id: 3, code: 'MTL', name: 'Montreal' },
      companyId: 2
    })
  })

  it('refuses a body that is not one', () => {
    expect(isPosBody(null)).toBe(false)
    expect(isPosBody({ ...SIGN_IN, employee: null })).toBe(false)
    expect(isPosBody({ ...SIGN_IN, store: { id: 3 } })).toBe(false)
  })
})

describe('the idle check', () => {
  it('comes just past the idle timeout', () => {
    expect(idleCheckDelayMs(posInfoFrom(SIGN_IN))).toBe((1800 + 30) * 1000)
  })

  it('is not made when the timeout is not known', () => {
    expect(idleCheckDelayMs({ ...posInfoFrom(SIGN_IN), idleTimeoutSeconds: 0 })).toBeNull()
  })
})

describe("a write that may change this computer's workstation", () => {
  it('is a successful save or action under /devices/workstations', () => {
    expect(changesWorkstations('PATCH', '/devices/workstations/7', 200)).toBe(true)
    expect(changesWorkstations('POST', '/devices/workstations/7/unpair', 200)).toBe(true)
    expect(changesWorkstations('POST', '/devices/workstations', 201)).toBe(true)
  })

  it('is not a read, a refusal, pairing or another resource', () => {
    expect(changesWorkstations('GET', '/devices/workstations/current', 200)).toBe(false)
    expect(changesWorkstations('PATCH', '/devices/workstations/7', 409)).toBe(false)
    expect(changesWorkstations('POST', '/devices/workstations/7/pair', 200)).toBe(false)
    expect(changesWorkstations('PATCH', '/devices/store-accounts/2', 200)).toBe(false)
    expect(changesWorkstations('PATCH', '/devices/workstationsX/2', 200)).toBe(false)
  })
})
