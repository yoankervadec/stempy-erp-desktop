import { useState } from 'react'
import type { ApiRequest } from '../../../src/shared/bridge'
import { ApiError } from '../api/client'
import type { TestPrintAnswer } from '../api/types'
import { useText } from '../platform/useText'
import type { PageAction } from '../shell/Page'
import { TestPrintModal, type TestPrintState } from './TestPrintDialog'

const TEST_PRINT: ApiRequest = { method: 'POST', path: '/devices/workstations/current/test-print' }

/**
 * "Test printer" (API_GUIDE 13h): the server writes the workstation's test page,
 * the main process sends it to the workstation's receipt printer, and a dialog
 * shows what came of it with the page as text. Nothing is recorded.
 */
export function useTestPrinter(): { action: PageAction; dialog: React.JSX.Element } {
  const t = useText()
  const [state, setState] = useState<TestPrintState>({ status: 'idle' })

  async function run(): Promise<void> {
    setState({ status: 'printing' })
    try {
      const { response, print } = await window.stempy.printer.print(TEST_PRINT)
      if (response.status < 200 || response.status >= 300 || !print) {
        setState({ status: 'error', error: new ApiError(response) })
        return
      }
      setState({ status: 'done', answer: response.body as TestPrintAnswer, print })
    } catch (e) {
      setState({ status: 'error', error: e })
    }
  }

  const action: PageAction = {
    key: 'testPrinter',
    label: t('testPrinter'),
    onClick: () => void run(),
    loading: state.status === 'printing'
  }
  const dialog = (
    <TestPrintModal
      opened={state.status === 'done' || state.status === 'error'}
      state={state}
      onRetry={() => void run()}
      onClose={() => setState({ status: 'idle' })}
    />
  )
  return { action, dialog }
}
