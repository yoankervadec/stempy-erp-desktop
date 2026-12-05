import { callJson } from './client'
import type { HistoryEntry, Id } from './types'
import type { DocumentType, NumberCounter, NumberSeries, OffsetPage } from './screenTypes'

/**
 * Document numbering (API_GUIDE section 8). `base` is the screen's path
 * ("/numbering"), as /meta names it. Series are never deleted: disabled.
 */

export function listDocumentTypes(base: string): Promise<DocumentType[]> {
  return callJson({ method: 'GET', path: `${base}/document-types` })
}

export function listSeries(
  base: string,
  filter: { documentType?: string },
  page: { limit: number; offset: number }
): Promise<OffsetPage<NumberSeries>> {
  return callJson({ method: 'GET', path: `${base}/series`, query: { ...filter, ...page } })
}

export function getSeries(base: string, id: Id): Promise<NumberSeries> {
  return callJson({ method: 'GET', path: `${base}/series/${id}` })
}

export function createSeries(base: string, body: Record<string, unknown>): Promise<NumberSeries> {
  return callJson({ method: 'POST', path: `${base}/series`, body })
}

/** `body` has the version last read and only the fields to change. */
export function updateSeries(
  base: string,
  id: Id,
  body: Record<string, unknown>
): Promise<NumberSeries> {
  return callJson({ method: 'PATCH', path: `${base}/series/${id}`, body })
}

export function listCounters(base: string, id: Id): Promise<NumberCounter[]> {
  return callJson({ method: 'GET', path: `${base}/series/${id}/counters` })
}

/** Moves a counter up (made if needed). 409 COUNTER_CANNOT_DECREASE: it would issue numbers again. */
export function setNextNumber(
  base: string,
  id: Id,
  body: Record<string, unknown>
): Promise<NumberCounter> {
  return callJson({ method: 'POST', path: `${base}/series/${id}/counters/set-next`, body })
}

export function seriesHistory(
  base: string,
  id: Id,
  page: { limit: number; offset: number }
): Promise<OffsetPage<HistoryEntry>> {
  return callJson({ method: 'GET', path: `${base}/series/${id}/history`, query: page })
}
