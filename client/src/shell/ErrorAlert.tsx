import { Alert, Button, Code, Group, List, Text } from '@mantine/core'
import { ApiError } from '../api/client'
import { copyDiagnostics, worthReporting } from '../platform/diagnostics'
import { useText } from '../platform/useText'

/**
 * Shows a failed call: the server's translated title and detail, and the
 * request id, so the problem can be found in the server log.
 */
export function ErrorAlert({
  error,
  onRetry,
  onClose,
  alternative
}: {
  error: unknown
  onRetry?: () => void
  /** A close button: the error is about something done once (an export), not the page. */
  onClose?: () => void
  /** Another way to get there (a PDF refused: Open in Excel), first among the buttons. */
  alternative?: { label: string; onClick: () => void } | null
}): React.JSX.Element {
  const t = useText()
  const reportable = worthReporting(error)
  let title: string
  let detail: string | undefined
  let requestId: string | undefined
  let fieldErrors: { field: string; message: string }[] = []
  if (error instanceof ApiError) {
    const p = error.problem
    title = p.code === 'NETWORK_ERROR' ? t('serverUnreachable') : p.title
    detail = p.detail
    requestId = p.requestId
    fieldErrors = p.errors ?? []
  } else {
    title = error instanceof Error ? error.message : String(error)
  }
  return (
    <Alert
      color="red"
      title={title}
      withCloseButton={!!onClose}
      onClose={onClose}
      closeButtonLabel={t('close')}
    >
      {detail && <Text size="sm">{detail}</Text>}
      {fieldErrors.length > 0 && (
        <List size="sm" mt={4}>
          {fieldErrors.map((e) => (
            <List.Item key={e.field}>
              <Code>{e.field}</Code> {e.message}
            </List.Item>
          ))}
        </List>
      )}
      {requestId && (
        <Text size="xs" c="dimmed" mt={4} style={{ userSelect: 'text' }}>
          {t('requestId')}: {requestId}
        </Text>
      )}
      {(onRetry || reportable || alternative) && (
        <Group mt="sm" gap="xs">
          {alternative && (
            <Button size="xs" variant="light" color="red" onClick={alternative.onClick}>
              {alternative.label}
            </Button>
          )}
          {onRetry && (
            <Button size="xs" variant="light" color="red" onClick={onRetry}>
              {t('retry')}
            </Button>
          )}
          {/* For a message to support: this error, then the app's diagnostics. */}
          {reportable && (
            <Button
              size="xs"
              variant="subtle"
              color="gray"
              onClick={() => void copyDiagnostics(t('diagnosticsCopied'), error)}
            >
              {t('copyDetails')}
            </Button>
          )}
        </Group>
      )}
    </Alert>
  )
}
