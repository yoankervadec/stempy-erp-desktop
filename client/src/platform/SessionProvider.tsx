import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { LanguageChoice, TimeZoneChoice } from '../../../src/shared/bridge'
import { ApiError } from '../api/client'
import { forgetMeta } from '../api/meta'
import { closePreferences } from './preferences'
import { queryClient } from './queryClient'
import { SessionContext, type SessionState } from './session'
import { setDisplayTimeZone } from './timeZone'
import { settleUnsaved } from './unsaved'

/** Drops everything read for the previous user, company or language. */
function clearCaches(): void {
  queryClient.clear()
  forgetMeta()
  // Until the next /auth/me: the machine's.
  setDisplayTimeZone(undefined)
}

/** Signed out: the sign-in form for the chosen server, or the server choice when there is none. */
async function signedOutState(): Promise<SessionState> {
  const server = await window.stempy.server.get().catch(() => null)
  return server ? { status: 'signedOut', server } : { status: 'noServer', previous: null }
}

/** Mirrors the main process's session; the token itself never comes here. */
export function SessionProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [state, setState] = useState<SessionState>({ status: 'loading' })

  useEffect(() => {
    let alive = true
    // The main process keeps the session across a renderer reload.
    window.stempy.session
      .get()
      .catch(() => null)
      .then(async (info) => {
        const next: SessionState = info ? { status: 'signedIn', info } : await signedOutState()
        if (alive) setState(next)
      })
    // Any 401: the main process has dropped the token; back to the sign-in form.
    const unsubscribe = window.stempy.session.onEnded(() => {
      void closePreferences()
      clearCaches()
      void signedOutState().then(setState)
    })
    // Another window switched company or language, signed in or out, chose a server: follow it.
    const unsubscribeChanged = window.stempy.session.onChanged(() => {
      void window.stempy.session
        .get()
        .catch(() => null)
        .then(async (info) => {
          const next: SessionState = info ? { status: 'signedIn', info } : await signedOutState()
          clearCaches()
          setState(next)
        })
    })
    return () => {
      alive = false
      unsubscribe()
      unsubscribeChanged()
    }
  }, [])

  const login = useCallback(async (userNo: string, password: string, staySignedIn = false) => {
    const { response, session } = await window.stempy.session.login(userNo, password, staySignedIn)
    if (!session) return new ApiError(response)
    clearCaches()
    setState({ status: 'signedIn', info: session })
    return null
  }, [])

  // Each of these remounts every screen: what is not saved is saved first, or
  // given up if the user says so (platform/unsaved.ts).
  const logout = useCallback(async () => {
    if (!(await settleUnsaved())) return
    // Written while the session still lets them be.
    await closePreferences()
    await window.stempy.session.logout()
    clearCaches()
    setState(await signedOutState())
  }, [])

  const connect = useCallback(async (input: string) => {
    const result = await window.stempy.server.connect(input)
    if (result.server) setState({ status: 'signedOut', server: result.server })
    return result
  }, [])

  const changeServer = useCallback(() => {
    setState((s) => (s.status === 'signedOut' ? { status: 'noServer', previous: s.server } : s))
  }, [])

  const cancelChangeServer = useCallback(() => {
    setState((s) =>
      s.status === 'noServer' && s.previous ? { status: 'signedOut', server: s.previous } : s
    )
  }, [])

  // Only the list: what is on screen stays (same user, same company).
  const refreshCompanies = useCallback(async () => {
    const info = await window.stempy.session.refreshCompanies().catch(() => null)
    if (!info) return
    setState((s) =>
      s.status === 'signedIn' && JSON.stringify(s.info.companies) !== JSON.stringify(info.companies)
        ? { status: 'signedIn', info }
        : s
    )
  }, [])

  const setCompany = useCallback(async (companyId: number) => {
    if (!(await settleUnsaved())) return
    const info = await window.stempy.session.setCompany(companyId)
    clearCaches()
    setState({ status: 'signedIn', info })
  }, [])

  const setLanguage = useCallback(async (language: LanguageChoice) => {
    if (!(await settleUnsaved())) return
    const { response, session } = await window.stempy.session.setLanguage(language)
    if (response.status !== 200) throw new ApiError(response)
    // Every text the server sent is in the old language.
    clearCaches()
    if (session) setState({ status: 'signedIn', info: session })
  }, [])

  const setTimeZone = useCallback(async (timeZone: TimeZoneChoice) => {
    if (!(await settleUnsaved())) return
    const { response, session } = await window.stempy.session.setTimeZone(timeZone)
    if (response.status !== 200) throw new ApiError(response)
    // Every moment shown, and /auth/me, are in the old zone.
    clearCaches()
    if (session) setState({ status: 'signedIn', info: session })
  }, [])

  const api = useMemo(
    () => ({
      state,
      connect,
      changeServer,
      cancelChangeServer,
      login,
      logout,
      refreshCompanies,
      setCompany,
      setLanguage,
      setTimeZone
    }),
    [
      state,
      connect,
      changeServer,
      cancelChangeServer,
      login,
      logout,
      refreshCompanies,
      setCompany,
      setLanguage,
      setTimeZone
    ]
  )
  return <SessionContext.Provider value={api}>{children}</SessionContext.Provider>
}
