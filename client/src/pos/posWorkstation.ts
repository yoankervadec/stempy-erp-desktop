import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import type { CurrentWorkstation } from '../../../src/shared/bridge'

/** The query of this computer's workstation, read again when the main process says it changed. */
export const CURRENT_WORKSTATION_KEY = ['workstation', 'current'] as const

/**
 * The workstation this computer is paired to in the company, as the main process
 * last read it (GET /devices/workstations/current: at sign-in, on a company
 * switch, after pairing and after a save or action on a workstation here); null
 * when not paired.
 */
export function useCurrentWorkstation(): CurrentWorkstation | null {
  const queryClient = useQueryClient()
  useEffect(
    () =>
      window.stempy.workstation.onChanged(
        () => void queryClient.invalidateQueries({ queryKey: CURRENT_WORKSTATION_KEY })
      ),
    [queryClient]
  )
  const { data } = useQuery({
    queryKey: CURRENT_WORKSTATION_KEY,
    queryFn: async () => (await window.stempy.workstation.current()) ?? null,
    staleTime: Infinity
  })
  return data ?? null
}

/**
 * Whether the POS is offered here: this computer is an enabled workstation
 * standing in a store. The server checks the rest (a store account, the same
 * store, the PIN).
 */
export function usePosOffered(): boolean {
  const row = useCurrentWorkstation()
  return row != null && row.siteId != null && row.isEnabled
}
