import type { Id, Instant, RowMeta } from './types'

/**
 * The rows the client-built screens' routes answer (/meta.screens: the
 * scheduler, document numbering). Not their schema: /meta describes their
 * fields (`fields`, by group), and the screens render whatever it lists. Each
 * type names only what this client's code reads by name; the rest of a row
 * comes through untyped (`[field: string]: unknown`).
 *
 * So a field the server adds needs nothing here. Add one only when code uses
 * it, and the compiler then follows a rename.
 */

/** The screens' lists: `{limit, offset}` only, no hasMore (a full page may have more). */
export interface OffsetPage<T> {
  data: T[]
  page: { limit: number; offset: number }
}

// ---------------------------------------------------------------------------
// Scheduler (API_GUIDE section 7; the screen "schedule")
// ---------------------------------------------------------------------------

/** GET /scheduler/job-types. `description` is English only: show `values.job`'s name. */
export interface JobType {
  key: string
  description: string
  /** Which schedules may run it (labelled by `values.jobScope`). */
  scope: string
  permission: string | null
  timeoutSeconds: number | null
  /** Fills a new schedule's empty timing and name. */
  defaultSchedule: { name: string; type: string; expression: string; timeZone: string } | null
  [field: string]: unknown
}

export interface Schedule {
  id: Id
  version: number
  /** can: update, delete, run, history. */
  _meta: RowMeta
  name: string
  jobKey: string
  /** false: no such job type on this server (texts.jobNotRegistered). */
  jobRegistered: boolean
  scope: string
  isEnabled: boolean
  nextRunAt: Instant | null
  lastRunAt: Instant | null
  lastStatus: string | null
  /** The last run ended badly. */
  lastFailed: boolean
  /** User ids, shown by user no. */
  createdBy: Id | null
  updatedBy: Id | null
  [field: string]: unknown
}

/** One execution of a schedule. */
export interface ScheduleRun {
  id: Id
  scheduleId: Id
  jobKey: string
  trigger: string
  status: string
  /** false while it is queued or running: followed until it is true. */
  isFinished: boolean
  /** Ended badly: drawn in red. */
  isFailure: boolean
  /** A user id, for a run by hand. */
  requestedBy: Id | null
  startedAt: Instant | null
  durationMs: number | null
  resultSummary: string | null
  errorMessage: string | null
  /** The stack trace: only for holders of scheduler.system.manage. */
  errorDetail: string | null
  [field: string]: unknown
}

/** GET .../preview, POST /scheduler/preview: the next fire times. */
export interface SchedulePreview {
  timeZone: string
  times: { at: Instant; local: string }[]
}

// ---------------------------------------------------------------------------
// Document numbering (API_GUIDE section 8; the screen "numberSeries")
// ---------------------------------------------------------------------------

/** GET /numbering/document-types. `description` is English only: show `values.documentType`'s name. */
export interface DocumentType {
  key: string
  description: string
  /** The values a caller passes in (STORE_NO), named by `values.parameter`. */
  parameters: string[]
  gaplessRequired: boolean
  /** Fills a new series' empty pattern and numbering. */
  defaultSeries: { code: string; pattern: string; mode: string } | null
  [field: string]: unknown
}

export interface NumberSeries {
  id: Id
  version: number
  /** can: update, setNext, history; locked: what a used series freezes. */
  _meta: RowMeta
  documentType: string
  code: string
  /** false: no module on this server declares the type (texts.typeNotRegistered). */
  typeRegistered: boolean
  /** User ids, shown by user no.; null: created by the server. */
  createdBy: Id | null
  updatedBy: Id | null
  [field: string]: unknown
}

/** One counter of a series: one per combination of parameter values. */
export interface NumberCounter {
  /** "STORE_NO=012;TERMINAL_NO=03", or "" without parameters. */
  scope: string
  params: Record<string, string>
  nextNumber: number
  [field: string]: unknown
}
