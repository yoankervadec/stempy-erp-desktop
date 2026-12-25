import { skipToken, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'
import type { Employee, ReasonCode, TaxExemptionType, TenderType, TillSetup } from './types'
import { posCall, posFresh } from './wire'

/** GET /pos/till-setup (API_GUIDE 13z): all a till needs to draw itself, with pos.sale.make alone. */
const SETUP = ['pos', 'setup'] as const

interface Kept {
  setup: TillSetup
  etag: string | null
}

/** `atSignIn`: the till opening asks again; the server says when nothing changed. */
function useSetup<T>(select: (kept: Kept) => T, atSignIn = false): UseQueryResult<T> {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: SETUP,
    queryFn: async (): Promise<Kept> => {
      const kept = queryClient.getQueryData<Kept>(SETUP)
      const fresh = await posFresh<TillSetup>('/pos/till-setup', kept?.etag)
      if (fresh) return { setup: fresh.body, etag: fresh.etag }
      if (!kept) throw new Error('Nothing kept of the till setup')
      return kept
    },
    select,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnMount: atSignIn ? 'always' : true
  })
}

/** Read with the till: a pane then opens ready, and an Enter typed at once is taken. */
export function useSetupReady(): void {
  useSetup((k) => k, true)
}

/** The currency of every cart; the till's own before anyone signed in. */
export function useCurrency(): string {
  const { data } = useQuery<Kept>({ queryKey: SETUP, queryFn: skipToken, gcTime: Infinity })
  return data?.setup.currency.code ?? 'CAD'
}

/** The enabled tender types, in the order of the payment buttons. */
export function useTenderTypes(): UseQueryResult<TenderType[]> {
  return useSetup((k) => k.setup.tenderTypes)
}

/** Who a sale may count for. */
export function useSalesStaff(): UseQueryResult<Employee[]> {
  return useSetup((k) => k.setup.salesStaff)
}

/** The enabled kinds of tax exemption. */
export function useTaxExemptions(): UseQueryResult<TaxExemptionType[]> {
  return useSetup((k) => k.setup.taxExemptions)
}

/** How cards are taken; NONE for a server that does not say. */
export function useCardTerminal(): string {
  // Older servers have no such setting.
  return useSetup((k) => k.setup.settings?.cardTerminal ?? 'NONE').data ?? 'NONE'
}

/** The enabled reasons of one kind (DISCOUNT, VOID...). */
export function useReasons(kind: string): UseQueryResult<ReasonCode[]> {
  return useSetup((k) => k.setup.reasonCodes.filter((r) => r.kind === kind))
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
