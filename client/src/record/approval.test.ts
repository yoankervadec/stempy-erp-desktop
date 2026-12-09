import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { documentResource, field } from '../test/fixtures'
import { approvalAsks, askPlace, isApprovalRefusal, onlyApprovalAsks } from './approval'

function refused(status: number, errors: { field: string; code: string }[]): ApiError {
  return new ApiError({
    status,
    body: {
      code: status === 429 ? 'LOGIN_RATE_LIMITED' : 'VALIDATION_FAILED',
      title: 'Refused',
      errors: errors.map((x) => ({ ...x, message: x.code }))
    },
    requestId: 'r1'
  } as never)
}

const ask = { field: 'lines[0].discountPercent', code: 'APPROVAL_REQUIRED' }

describe('approvalAsks', () => {
  it('are the errors when approval is all a save lacks', () => {
    expect(approvalAsks(refused(422, [ask]))).toHaveLength(1)
  })
  it('are none when something else is wrong too, or it is not a refused save', () => {
    expect(approvalAsks(refused(422, [ask, { field: 'customerId', code: 'REQUIRED' }]))).toBeNull()
    expect(approvalAsks(refused(422, []))).toBeNull()
    expect(approvalAsks(new Error('x'))).toBeNull()
  })
  it("let a document's calculation with only asks be saved, for its dialog", () => {
    expect(onlyApprovalAsks([{ ...ask, message: '' }])).toBe(true)
    expect(onlyApprovalAsks([{ field: 'x', code: 'REQUIRED', message: '' }])).toBe(false)
  })
})

describe('isApprovalRefusal', () => {
  it('is a wrong PIN, the approver over their limit, or too many tries', () => {
    expect(isApprovalRefusal(refused(422, [{ field: 'approval', code: 'INVALID_APPROVAL' }]))).toBe(
      true
    )
    expect(isApprovalRefusal(refused(429, []))).toBe(true)
    expect(isApprovalRefusal(refused(422, [ask]))).toBe(false)
  })
})

describe('askPlace', () => {
  const doc = documentResource(
    [field('discountPercent', 'decimal', { label: 'Invoice discount %' })],
    [field('discountPercent', 'decimal', { label: 'Discount %' })]
  )
  it("names a line's column with its line number, or a header field", () => {
    expect(askPlace(doc, 'lines[2].discountPercent')).toEqual({ label: 'Discount %', line: 3 })
    expect(askPlace(doc, 'discountPercent')).toEqual({ label: 'Invoice discount %', line: null })
    expect(askPlace(doc, 'other')).toEqual({ label: 'other', line: null })
  })
})
