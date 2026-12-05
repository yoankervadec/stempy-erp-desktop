import { call, callJson } from './client'
import type {
  HistoryEntry,
  Id,
  JobType,
  RunStatus,
  Schedule,
  SchedulePreview,
  SchedulerPage,
  ScheduleRun
} from './types'

/**
 * The scheduler (API_GUIDE section 7). `base` is the screen's path
 * ("/scheduler"), as /meta names it.
 */

export function listJobTypes(base: string): Promise<JobType[]> {
  return callJson<JobType[]>({ method: 'GET', path: `${base}/job-types` })
}

export function listSchedules(
  base: string,
  page: { limit: number; offset: number }
): Promise<SchedulerPage<Schedule>> {
  return callJson({ method: 'GET', path: `${base}/schedules`, query: page })
}

export function getSchedule(base: string, id: Id): Promise<Schedule> {
  return callJson({ method: 'GET', path: `${base}/schedules/${id}` })
}

export function createSchedule(base: string, body: Record<string, unknown>): Promise<Schedule> {
  return callJson({ method: 'POST', path: `${base}/schedules`, body })
}

/** `body` has the version last read and only the fields to change (null clears one). */
export function updateSchedule(
  base: string,
  id: Id,
  body: Record<string, unknown>
): Promise<Schedule> {
  return callJson({ method: 'PATCH', path: `${base}/schedules/${id}`, body })
}

export async function deleteSchedule(base: string, id: Id, version: number): Promise<void> {
  await call({ method: 'DELETE', path: `${base}/schedules/${id}`, query: { version } })
}

export function scheduleHistory(
  base: string,
  id: Id,
  page: { limit: number; offset: number }
): Promise<SchedulerPage<HistoryEntry>> {
  return callJson({ method: 'GET', path: `${base}/schedules/${id}/history`, query: page })
}

/** A stored schedule's next runs. */
export function previewSchedule(base: string, id: Id, count: number): Promise<SchedulePreview> {
  return callJson({ method: 'GET', path: `${base}/schedules/${id}/preview`, query: { count } })
}

/** The next runs of a schedule as typed, nothing saved (needs manage or system). */
export function previewDraft(
  base: string,
  body: Record<string, unknown>
): Promise<SchedulePreview> {
  return callJson({ method: 'POST', path: `${base}/preview`, body })
}

/**
 * Queues a run that acts as the caller (202). `body`: the screen's "runNow"
 * fields (parameters for this run). 409 RUN_ALREADY_QUEUED: one is waiting.
 */
export function runNow(base: string, id: Id, body?: Record<string, unknown>): Promise<ScheduleRun> {
  return callJson({ method: 'POST', path: `${base}/schedules/${id}/runs`, body })
}

export function listRuns(
  base: string,
  filter: { scheduleId?: Id; status?: RunStatus },
  page: { limit: number; offset: number }
): Promise<SchedulerPage<ScheduleRun>> {
  return callJson({ method: 'GET', path: `${base}/runs`, query: { ...filter, ...page } })
}

export function getRun(base: string, id: Id): Promise<ScheduleRun> {
  return callJson({ method: 'GET', path: `${base}/runs/${id}` })
}
