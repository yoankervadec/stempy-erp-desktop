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

/** Mirrors the main process's session; the token itself never comes here. */
export function SessionProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [state, setState] = useState<SessionState>({ status: 'loading' })

  useEffect(() => {
    let alive = true
    // The main process keeps the session across a renderer reload.
    window.stempy.session
      .get()
      .catch(() => null)
      .then((info) => {
        if (alive) setState(info ? { status: 'signedIn', info } : { status: 'signedOut' })
      })
    // Any 401: the main process has dropped the token; back to the sign-in form.
    const unsubscribe = window.stempy.session.onEnded(() => {
      void closePreferences()
      clearCaches()
      setState({ status: 'signedOut' })
    })
    // Another window switched company or language, signed in or out: follow it.
    const unsubscribeChanged = window.stempy.session.onChanged(() => {
      void window.stempy.session
        .get()
        .catch(() => null)
        .then((info) => {
          clearCaches()
          setState(info ? { status: 'signedIn', info } : { status: 'signedOut' })
        })
    })
    return () => {
      alive = false
      unsubscribe()
      unsubscribeChanged()
    }
  }, [])

  const login = useCallback(async (userNo: string, password: string) => {
    const { response, session } = await window.stempy.session.login(userNo, password)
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
    setState({ status: 'signedOut' })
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
    () => ({ state, login, logout, setCompany, setLanguage, setTimeZone }),
    [state, login, logout, setCompany, setLanguage, setTimeZone]
  )
  return <SessionContext.Provider value={api}>{children}</SessionContext.Provider>
}
