import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext } from 'react'
import { patchMe } from '../api/me'
import type { LocalDate, MeResponse } from '../api/types'

/**
 * GET /auth/me of the signed-in user in the current company: their time zone,
 * the company's today and the session's work date. Loaded with /meta (App's
 * SignedIn), so every screen below reads it synchronously.
 */
export const MeContext = createContext<MeResponse | null>(null)

/** The query key of /auth/me; the session's company, language and zone are in it. */
export const ME_KEY = 'me'

export function useMe(): MeResponse {
  const me = useContext(MeContext)
  if (!me) throw new Error('useMe outside a loaded MeContext')
  return me
}

/** The date new documents and "default": "workDate" inputs start at. */
export function useWorkDate(): LocalDate {
  const me = useMe()
  return me.workDate ?? me.today
}

/** Sets the session's work date (null: back to today); throws the ApiError when refused. */
export function useSetWorkDate(): (workDate: LocalDate | null) => Promise<void> {
  const client = useQueryClient()
  return useCallback(
    async (workDate) => {
      const me = await patchMe({ workDate })
      // Every window shares the session: the others read it again when they get the focus.
      client.setQueriesData<MeResponse>({ queryKey: [ME_KEY] }, () => me)
    },
    [client]
  )
}
