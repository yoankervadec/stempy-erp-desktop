import { useMemo, useState } from 'react'
import type { ApiRequest } from '../../../src/shared/bridge'
import { usePosText } from './texts'
import type { Printing, PrintState, Till } from './tillContext'
import type { Approval, PrintAnswer } from './types'
import { once, posPrint } from './wire'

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
      const { response, print } = await posPrint(once(request, key))
      if (print?.status === 'printed') {
        return setState({ status: 'printed', printer: print.target })
      }
      setState({
        status: 'failed',
        error: print?.status === 'failed' ? print.error : null,
        plain: (response.body as PrintAnswer).layout.plain,
        again: () => start(cartId, key, gift)
      })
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
