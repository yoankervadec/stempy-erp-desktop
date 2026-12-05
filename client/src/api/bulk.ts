import { callJson } from './client'
import type { BulkAction, BulkResult, Id } from './types'

/**
 * POST {bulk.path} { ids, params? }: each id runs on its own, in the order sent.
 * Always 200 with one result per id, unless the whole request is refused (a bad
 * body, a permission, too many ids): then an ApiError, and nothing ran.
 */
export function runBulk(
  bulk: BulkAction,
  ids: Id[],
  params?: Record<string, unknown>
): Promise<BulkResult> {
  return callJson<BulkResult>({
    method: 'POST',
    path: bulk.path,
    body: { ids, ...(params ? { params } : {}) }
  })
}

/** The ids in batches of at most `max` (the server refuses more with TOO_MANY_IDS). */
export function batches<T>(ids: T[], max: number): T[][] {
  const size = Math.max(1, max)
  const out: T[][] = []
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size))
  return out
}

/** X-Skipped-Ids ("13:NOT_FOUND, 14:NOT_FOUND"): the ids a bulk print left out, and why. */
export function parseSkippedIds(header: string | undefined): { id: Id; code: string }[] {
  if (!header) return []
  const out: { id: Id; code: string }[] = []
  for (const part of header.split(',')) {
    const m = /^\s*(\d+)\s*:\s*([A-Z0-9_]+)\s*$/.exec(part)
    if (m) out.push({ id: Number(m[1]), code: m[2] })
  }
  return out
}
