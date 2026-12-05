import { callJson } from './client'
import type { HomeResponse } from './types'

/** GET /home: the Role Center's cues and KPIs, counted now (never cached by the server). */
export function fetchHome(): Promise<HomeResponse> {
  return callJson<HomeResponse>({ method: 'GET', path: '/home' })
}
