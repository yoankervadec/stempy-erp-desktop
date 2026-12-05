import { callJson } from './client'
import type { MePatch, MeResponse } from './types'

/** GET /auth/me: who the user is here, their time zone, today and the work date. */
export function fetchMe(): Promise<MeResponse> {
  return callJson<MeResponse>({ method: 'GET', path: '/auth/me' })
}

/**
 * PATCH /auth/me with what changes; answers what is now in effect. The language
 * and the time zone go through the session (window.stempy.session), which
 * every window follows; this is for the session's work date.
 */
export function patchMe(body: MePatch): Promise<MeResponse> {
  return callJson<MeResponse>({ method: 'PATCH', path: '/auth/me', body })
}
