import { Center, Loader, Stack, Text } from '@mantine/core'
import { useEffect, useState } from 'react'
import type { PosSessionInfo } from '../../../src/shared/bridge'
import { call } from '../api/client'
import { useText } from '../platform/useText'
import { ErrorAlert } from '../shell/ErrorAlert'
import { ErrorBoundary } from '../shell/ErrorBoundary'
import { Page } from '../shell/Page'
import classes from './Pos.module.css'
import { PosSignIn } from './PosSignIn'
import { useTestPrinter } from './useTestPrinter'

type PosState =
  | { status: 'loading' }
  /** ended: the server ended the session before (a 401 on a POS request). */
  | { status: 'prompt'; ended: boolean }
  | { status: 'signedIn'; info: PosSessionInfo }

/**
 * The bare POS shell (API_GUIDE 13i): the staff ID and PIN prompt, then a band
 * with the cashier and "Switch cashier". The sale screens come later. A POS
 * session the server ends (the main process saw a 401 on its token) brings the
 * prompt back; the account stays signed in.
 */
export function PosPage(): React.JSX.Element {
  const t = useText()
  const [state, setState] = useState<PosState>({ status: 'loading' })
  const [switching, setSwitching] = useState(false)
  const testPrinter = useTestPrinter()

  useEffect(() => {
    let alive = true
    void window.stempy.pos
      .get()
      .catch(() => null)
      .then((info) => {
        if (alive)
          setState(info ? { status: 'signedIn', info } : { status: 'prompt', ended: false })
      })
    const unsubscribe = window.stempy.pos.onEnded(() => setState({ status: 'prompt', ended: true }))
    return () => {
      alive = false
      unsubscribe()
    }
  }, [])

  async function switchCashier(): Promise<void> {
    setSwitching(true)
    try {
      await window.stempy.pos.signOut()
    } finally {
      setSwitching(false)
      setState({ status: 'prompt', ended: false })
    }
  }

  // The printer is the workstation's, not the cashier's: tested signed in or not.
  const actions = [
    state.status === 'signedIn'
      ? [
          {
            key: 'switchCashier',
            label: t('posSwitchCashier'),
            onClick: () => void switchCashier(),
            loading: switching
          }
        ]
      : [],
    [testPrinter.action]
  ]

  return (
    <Page title={t('pos')} actions={actions}>
      <ErrorBoundary scope="pos" resetKey={state.status}>
        {state.status === 'loading' && (
          <Center p="md">
            <Loader size="sm" />
          </Center>
        )}
        {state.status === 'prompt' && (
          <PosSignIn
            ended={state.ended}
            onSignedIn={(info) => setState({ status: 'signedIn', info })}
          />
        )}
        {state.status === 'signedIn' && <SignedIn info={state.info} />}
      </ErrorBoundary>
      {testPrinter.dialog}
    </Page>
  )
}

/**
 * Signed in: the band, and the session checked with the server as it stands now
 * (GET /pos/session with the POS token). A 401 there ends it: the main process
 * says so and the prompt comes back.
 */
function SignedIn({ info }: { info: PosSessionInfo }): React.JSX.Element {
  const t = useText()
  const [error, setError] = useState<unknown>(null)
  useEffect(() => {
    let alive = true
    call({ method: 'GET', path: '/pos/session', pos: true }).catch((e: unknown) => {
      if (alive && (e as { status?: number }).status !== 401) setError(e)
    })
    return () => {
      alive = false
    }
  }, [info.employee.id])
  const role = info.employee.posRole
  return (
    <Stack gap="sm">
      <div className={classes.band} data-pos-band>
        <Field
          label={t('posCashier')}
          value={`${info.employee.name} (${info.employee.employeeNo})`}
        />
        {role && <Field label={t('posRole')} value={role.name} />}
        <Field label={t('posStore')} value={`${info.store.code} - ${info.store.name}`} />
        <Field label={t('posWorkstation')} value={info.workstation.code} />
      </div>
      {error !== null && <ErrorAlert error={error} onClose={() => setError(null)} />}
      <Text size="sm" c="dimmed">
        {t('posNoScreens')}
      </Text>
    </Stack>
  )
}

function Field({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div>
      <span className={classes.label}>{label}</span>
      <span className={classes.value}>{value}</span>
    </div>
  )
}
