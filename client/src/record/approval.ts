import { ApiError } from '../api/client'
import type { FieldError, MetaResource } from '../api/types'
import { inlineCollections } from './values'

/**
 * Approvals by PIN (API_GUIDE 13e, CLIENT_UPDATES 2026-12-06): a save above the
 * user's limit is refused with APPROVAL_REQUIRED on the field that asks too
 * much. The same body sent again with `approval: {userNo, pin}` is saved when
 * a supervisor's PIN covers it. The server decides every limit; this only
 * recognises its answers.
 */
export const APPROVAL_REQUIRED = 'APPROVAL_REQUIRED'

/** A supervisor's user number and PIN: sent once, never kept. */
export interface Approval {
  userNo: string
  pin: string
}

/**
 * The asks of a refused save when approval is all it lacks: every field error
 * is APPROVAL_REQUIRED. Null otherwise (other problems come first: an approval
 * would not save it).
 */
export function approvalAsks(e: unknown): FieldError[] | null {
  if (!(e instanceof ApiError) || e.status !== 422) return null
  const errors = e.problem.errors ?? []
  if (errors.length === 0 || errors.some((x) => x.code !== APPROVAL_REQUIRED)) return null
  return errors
}

/** Only approval asks among a /calculate's errors: a save is worth trying, for its PIN dialog. */
export function onlyApprovalAsks(errors: FieldError[]): boolean {
  return errors.every((x) => x.code === APPROVAL_REQUIRED)
}

/**
 * A refusal of the approval itself (wrong PIN, the approver's own limit, too
 * many tries): shown in the PIN dialog, not on the record.
 */
export function isApprovalRefusal(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false
  if (e.status === 429) return true
  return (e.problem.errors ?? []).some((x) => x.field === 'approval')
}

/**
 * Where an ask is, for the dialog: a header field's label, or a line's column
 * label with its line number (1-based). The raw path when the form lacks it.
 */
export function askPlace(
  resource: MetaResource,
  path: string
): { label: string; line: number | null } {
  const m = /^(\w+)\[(\d+)\]\.(\w+)$/.exec(path)
  if (m) {
    const c = inlineCollections(resource).find((x) => x.name === m[1])
    const col = c?.columns.find((x) => x.name === m[3])
    return { label: col?.label ?? path, line: Number(m[2]) + 1 }
  }
  return { label: resource.fields.find((f) => f.name === path)?.label ?? path, line: null }
}
