import { Alert, Button, Group, Modal, Stack, Text } from '@mantine/core'
import type { PrintOutcome } from '../../../src/shared/bridge'
import type { TestPrintAnswer } from '../api/types'
import { useIsTopModal } from '../platform/modalStack'
import { useText } from '../platform/useText'
import { CommandLayer } from '../shell/CommandBar'
import { ErrorAlert } from '../shell/ErrorAlert'
import { ErrorBoundary } from '../shell/ErrorBoundary'
import classes from './Pos.module.css'

/** Where a test print stands: idle and printing show nothing, done and error the dialog. */
export type TestPrintState =
  | { status: 'idle' }
  | { status: 'printing' }
  | { status: 'done'; answer: TestPrintAnswer; print: PrintOutcome }
  | { status: 'error'; error: unknown }

/** The test print's outcome and its page as text. */
export function TestPrintModal({
  opened,
  state,
  onRetry,
  onClose
}: {
  opened: boolean
  state: TestPrintState
  onRetry: () => void
  onClose: () => void
}): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal(opened)
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t('testPrinter')}
      centered
      size="auto"
      closeOnEscape={top}
    >
      {opened && <CommandLayer actions={[]} level="modal" />}
      <ErrorBoundary scope="testPrinter">
        {state.status === 'error' && <ErrorAlert error={state.error} onRetry={onRetry} />}
        {state.status === 'done' && (
          <Outcome answer={state.answer} print={state.print} onRetry={onRetry} />
        )}
      </ErrorBoundary>
      <Group justify="flex-end" mt="md">
        <Button variant="default" onClick={onClose} data-autofocus>
          {t('close')}
        </Button>
      </Group>
    </Modal>
  )
}

function Outcome({
  answer,
  print,
  onRetry
}: {
  answer: TestPrintAnswer
  print: PrintOutcome
  onRetry: () => void
}): React.JSX.Element {
  const t = useText()
  return (
    <Stack gap="sm">
      {print.status === 'printed' && (
        <Alert color="green" data-print-outcome="printed">
          <Text size="sm">{t('testPrinterSent', { printer: print.target })}</Text>
          <Text size="sm">{t('testPrinterRuler')}</Text>
        </Alert>
      )}
      {print.status === 'noPrinter' && (
        <Alert color="gray" data-print-outcome="noPrinter">
          <Text size="sm">{t('testPrinterNone')}</Text>
        </Alert>
      )}
      {print.status === 'failed' && (
        <Alert color="red" data-print-outcome="failed">
          <Text size="sm" fw={600}>
            {t('testPrinterFailed', { printer: print.target })}
          </Text>
          <Text size="sm" ff="monospace" className={classes.printError}>
            {print.error}
          </Text>
          <Group mt="xs">
            <Button size="xs" variant="default" onClick={onRetry}>
              {t('retry')}
            </Button>
          </Group>
        </Alert>
      )}
      {/* As wide as the paper: the server's columns. */}
      <pre
        className={classes.receipt}
        style={{ '--receipt-columns': answer.columns } as React.CSSProperties}
      >
        {answer.plain}
      </pre>
    </Stack>
  )
}
