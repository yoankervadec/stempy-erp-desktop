import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import type { PosSessionInfo } from '../../../src/shared/bridge'
import { ApiError } from '../api/client'
import { Frame } from './Frame'
import { Big } from './parts'
import { StaffPin } from './StaffPin'
import { usePosText } from './texts'
import { Till } from './Till'
import type { Drawer } from './types'
import classes from './Till.module.css'
import { messageOf, posCall } from './wire'

type PosState =
  | { status: 'loading' }
  /** ended: the server ended the session before (a 401 on a POS request). */
  | { status: 'prompt'; ended: boolean }
  | { status: 'signedIn'; info: PosSessionInfo }

/**
 * The POS (API_GUIDE 13i to 13p), over the whole window: the staff ID and PIN, then
 * the till. A POS session the server ends (the main process saw a 401 on its token)
 * brings the prompt back; the account stays signed in, and the cart is on the server.
 */
export function PosPage(): React.JSX.Element {
  const navigate = useNavigate()
  const [state, setState] = useState<PosState>({ status: 'loading' })
  const exit = (): void => void navigate({ to: '/' })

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

  function switchCashier(): void {
    void window.stempy.pos.signOut().finally(() => setState({ status: 'prompt', ended: false }))
  }

  if (state.status === 'signedIn') {
    // Keyed: another cashier starts from what the server says, not the last one's panes.
    return (
      <Register
        key={state.info.employee.id}
        info={state.info}
        onSignOut={switchCashier}
        onExit={exit}
      />
    )
  }
  return (
    <SignIn
      loading={state.status === 'loading'}
      ended={state.status === 'prompt' && state.ended}
      onSignedIn={(info) => setState({ status: 'signedIn', info })}
      onExit={exit}
    />
  )
}

const nothing = (): void => undefined

function ExitButton({ onExit }: { onExit: () => void }): React.JSX.Element {
  const t = usePosText()
  return (
    <button type="button" className={classes.topEnd} onClick={onExit}>
      {t('exit')}
    </button>
  )
}

/** An employee's staff ID and PIN. The PIN goes to the main process and the server only. */
function SignIn({
  loading,
  ended,
  onSignedIn,
  onExit
}: {
  loading: boolean
  ended: boolean
  onSignedIn: (info: PosSessionInfo) => void
  onExit: () => void
}): React.JSX.Element {
  const t = usePosText()
  return (
    <Frame
      bar={<ExitButton onExit={onExit} />}
      shown={loading ? 'loading' : 'signIn'}
      notice={null}
      onNoticeEnd={nothing}
      onBack={nothing}
      right={
        !loading && (
          <StaffPin
            first
            title={t('signIn')}
            idLabel={t('staffId')}
            action={t('signIn')}
            onSubmit={async (employeeNo, pin) => {
              try {
                const { response, pos } = await window.stempy.pos.signIn(employeeNo, pin)
                if (!pos) return messageOf(new ApiError(response))
                onSignedIn(pos)
                return null
              } catch (e) {
                return messageOf(e)
              }
            }}
          >
            {ended && <p className={classes.notice}>{t('sessionEnded')}</p>}
          </StaffPin>
        )
      }
    >
      <div className={classes.empty} data-pos-prompt={!loading || undefined}>
        <p>{loading ? '...' : t('staffIdHint')}</p>
      </div>
    </Frame>
  )
}

/** The register standing on this workstation, and its drawer: read before the till shows. */
function Register({
  info,
  onSignOut,
  onExit
}: {
  info: PosSessionInfo
  onSignOut: () => void
  onExit: () => void
}): React.JSX.Element {
  const t = usePosText()
  const { data, error, refetch } = useQuery({
    queryKey: ['pos', 'drawer', info.employee.id],
    queryFn: () => posCall<Drawer>({ method: 'GET', path: '/pos/drawer' }),
    staleTime: 0,
    gcTime: 0,
    // Read once: from then on the till keeps it (a remount would lose its panes).
    refetchOnMount: true,
    refetchOnReconnect: false
  })
  if (data) return <Till info={info} drawer={data} onSignOut={onSignOut} onExit={onExit} />
  return (
    <Frame
      bar={<ExitButton onExit={onExit} />}
      shown={error ? 'noRegister' : 'loading'}
      notice={null}
      onNoticeEnd={nothing}
      onBack={nothing}
      right={
        error && (
          <section className={classes.pane}>
            <div className={classes.paneBody}>
              <p className={classes.refused} role="alert">
                {messageOf(error)}
              </p>
              <Big onClick={() => void refetch()}>{t('tryAgain')}</Big>
              <Big onClick={onSignOut}>{t('switchCashier')}</Big>
            </div>
          </section>
        )
      }
    >
      <div className={classes.empty}>
        <p>{error ? '' : '...'}</p>
      </div>
    </Frame>
  )
}
