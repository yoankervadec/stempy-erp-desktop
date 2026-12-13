import { useQuery } from '@tanstack/react-query'
import type { CurrentWorkstation } from '../../../src/shared/bridge'

/** The query of this computer's workstation, read again after a pairing. */
export const CURRENT_WORKSTATION_KEY = ['workstation', 'current'] as const

/**
 * The workstation this computer is paired to in the company, as the main process
 * read it at sign-in (GET /devices/workstations/current); null when not paired.
 */
export function useCurrentWorkstation(): CurrentWorkstation | null {
  const { data } = useQuery({
    queryKey: CURRENT_WORKSTATION_KEY,
    queryFn: async () => (await window.stempy.workstation.current()) ?? null,
    staleTime: Infinity
  })
  return data ?? null
}

/**
 * Whether the POS is offered here: this computer is a workstation standing in a
 * store. The server checks the rest (a store account, the same store, the PIN).
 */
export function usePosOffered(): boolean {
  return useCurrentWorkstation()?.siteId != null
}
