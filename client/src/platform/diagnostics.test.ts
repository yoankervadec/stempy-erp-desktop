import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { errorNote, worthReporting } from './diagnostics'

const apiError = (status: number, body: unknown): ApiError =>
  new ApiError({
    status,
    requestId: 'req-1',
    etag: null,
    location: null,
    idempotentReplayed: false,
    body
  })

describe('worthReporting', () => {
  it('leaves out what the user corrects', () => {
    for (const status of [400, 401, 409, 422]) {
      expect(worthReporting(apiError(status, { code: 'X', title: 'x', status }))).toBe(false)
    }
  })

  it('keeps failures of the server or the app', () => {
    expect(worthReporting(apiError(0, null))).toBe(true)
    expect(worthReporting(apiError(500, null))).toBe(true)
    expect(worthReporting(apiError(403, { code: 'FORBIDDEN', title: 'No', status: 403 }))).toBe(
      true
    )
    expect(worthReporting(new Error('bug'))).toBe(true)
  })
})

describe('errorNote', () => {
  it('names the problem, its field errors and its request id', () => {
    const note = errorNote(
      apiError(422, {
        code: 'VALIDATION',
        title: 'Invalid',
        status: 422,
        detail: 'Check the fields',
        errors: [{ field: 'name', code: 'REQUIRED', message: 'Required' }]
      })
    )
    expect(note).toBe(
      'Invalid (422 VALIDATION)\nCheck the fields\nname: REQUIRED Required\nRequest id: req-1'
    )
  })

  it('gives an unreachable server its reason', () => {
    const real = errorNote(
      new ApiError({
        status: 0,
        requestId: 'req-2',
        etag: null,
        location: null,
        idempotentReplayed: false,
        body: null,
        networkError: 'http://srv: ECONNREFUSED'
      })
    )
    expect(real).toBe(
      'Server unreachable (0 NETWORK_ERROR)\nhttp://srv: ECONNREFUSED\nRequest id: req-2'
    )
  })
})
