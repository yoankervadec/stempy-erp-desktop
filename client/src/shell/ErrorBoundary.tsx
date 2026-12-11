import { Alert, Button, Code, Group, Text } from '@mantine/core'
import { Component, useState, type ReactNode } from 'react'
import { ApiError } from '../api/client'
import { copyDiagnostics } from '../platform/diagnostics'
import { checkFault } from '../platform/faults'
import type { TextKey } from '../platform/i18n'
import { useText } from '../platform/useText'

/**
 * Where a render error was caught, which says what the user can still do:
 * "part" a page or a tab (the rest of the window works), "record" a record's
 * modal (it can be closed), "window" nothing left around it (reload).
 */
export type CrashKind = 'part' | 'record' | 'window'

const TITLES: TextKey[] = ['crash.1', 'crash.2', 'crash.3', 'crash.4', 'crash.5', 'crash.6']

const BODIES: Record<CrashKind, TextKey> = {
  part: 'crashBody',
  record: 'crashBodyRecord',
  window: 'crashBodyWindow'
}

/** The error's own words: the server's title for a failed call, else the message. */
function describe(error: unknown): { message: string; requestId?: string } {
  if (error instanceof ApiError)
    return { message: error.problem.title, requestId: error.problem.requestId }
  if (error instanceof Error) return { message: `${error.name}: ${error.message}` }
  return { message: String(error) }
}

/**
 * What a caught render error shows in place of what failed: a light-hearted title,
 * what still works, the error and its request id when there is one, Try again and
 * Copy diagnostics (the error first, for a message to support).
 */
export function CrashPanel({
  error,
  kind = 'part',
  onReset,
  extra
}: {
  error: unknown
  kind?: CrashKind
  /** Draws what failed again (Try again); absent: nothing to retry. */
  onReset?: () => void
  /** Another button, after Try again (Close, Reload). */
  extra?: { label: string; onClick: () => void }
}): React.JSX.Element {
  const t = useText()
  // One title per crash, kept while it is shown.
  const [title] = useState(() => TITLES[Math.floor(Math.random() * TITLES.length)])
  const { message, requestId } = describe(error)
  return (
    <Alert color="red" title={t(title)} data-crash={kind} role="alert">
      <Text size="sm">{t(BODIES[kind])}</Text>
      <Code block mt="xs" style={{ whiteSpace: 'pre-wrap', userSelect: 'text' }}>
        {message}
      </Code>
      {requestId && (
        <Text size="xs" c="dimmed" mt={4} style={{ userSelect: 'text' }}>
          {t('requestId')}: {requestId}
        </Text>
      )}
      <Group mt="sm" gap="xs">
        {onReset && (
          <Button size="xs" variant="light" color="red" onClick={onReset}>
            {t('tryAgain')}
          </Button>
        )}
        {extra && (
          <Button size="xs" variant="light" color="red" onClick={extra.onClick}>
            {extra.label}
          </Button>
        )}
        <Button
          size="xs"
          variant="subtle"
          color="gray"
          onClick={() => void copyDiagnostics(t('diagnosticsCopied'), error)}
        >
          {t('copyDiagnostics')}
        </Button>
      </Group>
    </Alert>
  )
}

/** Throws when an e2e test asked this place to fail (platform/faults.ts). */
function FaultPoint({ scope, children }: { scope: string; children: ReactNode }): ReactNode {
  checkFault(scope)
  return children
}

interface Props {
  /** Names the place, for tests that force it to fail: "tab:company.logo". */
  scope: string
  kind?: CrashKind
  /** A new value clears a caught error (another record, another tab). */
  resetKey?: unknown
  /** In place of the default panel; gets the error and a reset. */
  fallback?: (error: unknown, reset: () => void) => ReactNode
  children: ReactNode
}

interface State {
  /** Boxed: anything can be thrown, undefined included. */
  caught: { error: unknown } | null
  resetKey: unknown
}

/**
 * Catches a render error below it and shows CrashPanel instead, so one bad value
 * blanks only the part it is in. Logging is done once for every boundary, the
 * router's included, by the root's onCaughtError (main.tsx).
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { caught: null, resetKey: this.props.resetKey }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { caught: { error } }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (Object.is(props.resetKey, state.resetKey)) return null
    return { resetKey: props.resetKey, caught: null }
  }

  reset = (): void => this.setState({ caught: null })

  render(): ReactNode {
    const { caught } = this.state
    if (caught) {
      return this.props.fallback ? (
        this.props.fallback(caught.error, this.reset)
      ) : (
        <CrashPanel error={caught.error} kind={this.props.kind} onReset={this.reset} />
      )
    }
    return <FaultPoint scope={this.props.scope}>{this.props.children}</FaultPoint>
  }
}
