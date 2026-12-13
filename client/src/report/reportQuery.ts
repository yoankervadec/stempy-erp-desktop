import { queryOptions } from '@tanstack/react-query'
import { callJson } from '../api/client'
import type { MetaReport } from '../api/types'
import { REPORT_FORM_ONLY } from '../platform/drillDown'

/** A report's parameters as the URL carries them: text, as the server reads them. */
export type ReportQuery = Record<string, string>

/** The run the URL names: this report's parameters from it (other keys are ignored). */
export function reportAsked(report: MetaReport, search: ReportQuery): ReportQuery {
  const q: ReportQuery = {}
  for (const p of report.params) if (search[p.name] !== undefined) q[p.name] = search[p.name]
  return q
}

/**
 * Whether the URL runs the report: one without parameters always does; a link that
 * left a required parameter empty (REPORT_FORM_ONLY) only fills the form.
 */
export function reportRunsFromUrl(
  report: MetaReport,
  asked: ReportQuery,
  search: ReportQuery
): boolean {
  return (
    report.params.length === 0 ||
    (Object.keys(asked).length > 0 && search[REPORT_FORM_ONLY] === undefined)
  )
}

/** A run's answer: GET {path} with its parameters. */
// The options' type is queryOptions' own (it carries the key's data type).
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function reportQueryOptions(report: MetaReport, asked: ReportQuery) {
  return queryOptions({
    queryKey: ['report', report.key, asked],
    queryFn: () =>
      callJson<Record<string, unknown>>({ method: 'GET', path: report.path, query: asked }),
    // Read just before the page showed (its route's loader): not asked again on mount.
    staleTime: 5_000
  })
}
