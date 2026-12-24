import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'
import type { ListResponse } from '../api/types'
import type { ReasonCode, TenderType } from './types'
import { posCall } from './wire'

/**
 * What a till needs to draw itself: how it is paid, and why something is done. Read
 * from the back office's own routes, so the store account needs a role that reads
 * them (posAdmin.tenderType.read, pricing.reasonCode.read) until the server gives a
 * till its setup with pos.sale.make alone (POS server ask, "What a till needs").
 */
const SETUP = ['pos', 'setup'] as const
const enabled = { field: 'isEnabled', op: 'equals', value: true }

async function rows<T>(path: string): Promise<T[]> {
  const page = await posCall<ListResponse<never>>({
    method: 'QUERY',
    path,
    body: { where: enabled, page: { limit: 200 } }
  })
  return page.data as unknown as T[]
}

/** The enabled tender types, in the order of the payment buttons. */
export function useTenderTypes(): UseQueryResult<TenderType[]> {
  return useQuery({
    queryKey: [...SETUP, 'tenderTypes'],
    queryFn: async () =>
      (await rows<TenderType>('/pos/tender-types')).sort((a, b) => a.sortOrder - b.sortOrder)
  })
}

/** The enabled reasons of one kind (DISCOUNT, VOID...). */
export function useReasons(kind: string): UseQueryResult<ReasonCode[]> {
  return useQuery({
    queryKey: [...SETUP, 'reasonCodes'],
    queryFn: () => rows<ReasonCode>('/pricing/reason-codes'),
    select: (all) => all.filter((r) => r.kind === kind)
  })
}

/** Read with the till: a pane then opens ready, and an Enter typed at once is taken. */
export function useSetupReady(): void {
  useTenderTypes()
  useReasons('')
}

/** The reason chosen, the first one until then. */
export function useReason(
  kind: string,
  first?: string | null
): [string | null, (code: string) => void] {
  const [chosen, setChosen] = useState(first ?? null)
  const { data } = useReasons(kind)
  return [chosen ?? data?.[0]?.code ?? null, setChosen]
}

/** What the signed-in cashier's POS role gives, to show or hide a button. */
export function usePosPermissions(employeeId: number): UseQueryResult<string[]> {
  return useQuery({
    queryKey: ['pos', 'permissions', employeeId],
    // A role may change between two shifts.
    staleTime: 0,
    queryFn: async () =>
      (await posCall<{ permissions: string[] }>({ method: 'GET', path: '/auth/me' })).permissions
  })
}
