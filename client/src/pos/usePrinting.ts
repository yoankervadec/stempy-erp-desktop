import { useMemo, useState } from 'react'
import type { ApiRequest, PrintResult } from '../../../src/shared/bridge'
import { usePosText } from './texts'
import type { Printing, PrintState, Slips, Till } from './tillContext'
import type { Approval, PrintAnswer } from './types'
import { once, posPrint } from './wire'

/** What became of a job; `again` asks for the same one. */
function outcomeOf({ response, print }: PrintResult, again: () => void): PrintState {
  const { layout } = response.body as PrintAnswer
  if (print?.status === 'printed') return { status: 'printed', printer: print.target }
  // Nothing on paper: only the drawer, or no job at all.
  if (!layout || print?.status === 'nothing') return { status: 'none' }
  const error = print?.status === 'failed' ? print.error : null
  return { status: 'failed', error, plain: layout.plain, again }
}

/**
 * Receipts (API_GUIDE 13n): the server writes them and the main process hands them to
 * the printer. Each print has its own Idempotency-Key: one that did not come out is
 * asked for again with the same key, and is still the original, not a copy.
 */
export function usePrinting(attempt: Till['attempt'], report: Till['report']): Printing {
  const t = usePosText()
  const [state, setState] = useState<PrintState>({ status: 'none' })
  return useMemo(() => {
    async function run(
      cartId: number,
      key: string,
      gift: boolean,
      approval?: Approval
    ): Promise<void> {
      const request: ApiRequest = {
        method: 'POST',
        path: `/pos/carts/${cartId}/receipts`,
        body: { ...(gift && { gift }), ...(approval && { approval }) }
      }
      setState(outcomeOf(await posPrint(once(request, key)), () => start(cartId, key, gift)))
    }
    function start(cartId: number, key: string, gift = false): void {
      setState({ status: 'printing' })
      run(cartId, key, gift).catch((e: unknown) => {
        setState({ status: 'none' })
        report(e)
      })
    }
    return {
      state,
      original: (cartId) => start(cartId, crypto.randomUUID()),
      copy: (cartId, receiptNo, gift = false) => {
        const key = crypto.randomUUID()
        const title = `${t(gift ? 'giftReceipt' : 'printAgain')} - ${receiptNo}`
        attempt(title, (approval) => run(cartId, key, gift, approval))
      },
      clear: () => setState({ status: 'none' })
    }
  }, [state, attempt, report, t])
}

/**
 * The drawer's kick, its slips and the reports (API_GUIDE 13k): the job comes with the
 * answer of what was done, so there is one request for both. A slip that did not come
 * out is asked for again: a movement with the same Idempotency-Key, which records
 * nothing more, or the `reprint` route given.
 */
export function useSlips(report: Till['report']): Slips {
  const t = usePosText()
  const [state, setState] = useState<PrintState>({ status: 'none' })
  return useMemo(() => {
    const send: Slips['send'] = async <T>(request: ApiRequest, reprint = request) => {
      setState({ status: 'printing' })
      try {
        const result = await posPrint(request)
        setState(outcomeOf(result, () => void send(reprint).catch(report)))
        const { layout } = result.response.body as PrintAnswer
        // No paper to show it beside: the caller says it.
        const { print } = result
        const stuck = !layout && print?.status === 'failed' ? print.error : null
        return {
          body: result.response.body as T,
          trouble: stuck === null ? null : t('drawerStuck', { error: stuck })
        }
      } catch (e) {
        setState({ status: 'none' })
        throw e
      }
    }
    return { state, send, clear: () => setState({ status: 'none' }) }
  }, [state, report, t])
}
