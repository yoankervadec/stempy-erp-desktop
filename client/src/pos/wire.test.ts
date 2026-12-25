import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { refusedLines } from './wire'

const refusal = (...errors: { field: string; code: string; message: string }[]): ApiError =>
  new ApiError({
    status: 422,
    etag: null,
    body: { title: 'Refused', status: 422, code: 'VALIDATION_FAILED', errors }
  } as unknown as ConstructorParameters<typeof ApiError>[0])

describe('the lines refused among those sent', () => {
  it('counts from the lines the cart had', () => {
    const e = refusal(
      { field: 'lines[2].returnOfLineId', code: 'NO_PRICE_DROP', message: 'no drop' },
      { field: 'lines[4].returnOfLineId', code: 'NOTHING_HELD', message: 'all back' }
    )
    expect(refusedLines(e, 2)).toEqual({ 0: 'no drop', 2: 'all back' })
  })

  it('leaves out what is about the cart or its own lines', () => {
    const e = refusal(
      { field: 'version', code: 'REQUIRED', message: 'is required' },
      { field: 'lines[0].quantity', code: 'MUST_BE_POSITIVE', message: 'above 0' }
    )
    expect(refusedLines(e, 1)).toEqual({})
    expect(refusedLines(new Error('lost'), 0)).toEqual({})
  })
})
