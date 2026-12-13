import { useQuery } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { fetchMe } from './api/me'
import { fetchMeta } from './api/meta'
import { SUPPORTED_API_VERSION, type Language } from './api/types'
import { ME_KEY, MeContext } from './platform/me'
import { MetaContext } from './platform/meta'
import { setDisplayTimeZone } from './platform/timeZone'
import { loadPreferences, PreferencesContext } from './platform/preferences'
import { useSession, useSessionInfo } from './platform/session'
import { router } from './router'
import { CompanyPicker } from './shell/CompanyPicker'
import { ErrorAlert } from './shell/ErrorAlert'
import { ConnectPage } from './shell/ConnectPage'
import { LoginPage } from './shell/LoginPage'
import { Splash } from './shell/Splash'
import { TitleBand } from './shell/TitleBand'
import { isTableWindow } from './platform/windowKind'
import { useApplyDisplay, useDisplay } from './platform/display'
import { DateFormatContext, setDateFormat as applyDateFormat } from './platform/dateFormat'
import { UpdateRequired } from './shell/UpdateRequired'

/** Signed in, in a company: load /meta, then the screens. */
function SignedIn(): React.JSX.Element {
  const info = useSessionInfo()
  // Fetched at sign-in, on a company switch and on a language change (the session
  // clears the cache on each), never per screen.
  const meta = useQuery({
    queryKey: ['meta', info.companyId, info.user.language],
    queryFn: fetchMeta,
    staleTime: Infinity,
    gcTime: Infinity
  })
  // The time zone, today and the work date. The work date belongs to the session, which
  // every window shares: read again when this window gets the focus.
  const me = useQuery({
    queryKey: [ME_KEY, info.companyId, info.user.language, info.user.timeZone],
    queryFn: fetchMe,
    staleTime: 10_000,
    refetchOnWindowFocus: 'always'
  })
  // The user's own: read once per sign-in, kept across company switches.
  const preferences = useQuery({
    queryKey: ['preferences', info.user.id],
    queryFn: () => loadPreferences(info.user.id),
    staleTime: Infinity,
    gcTime: Infinity
  })

  // Another company's or language's /meta: the route loaders ran with the one before
  // (a link that switches company navigates at once), so they run again with this one.
  const loadedMeta = useRef(meta.data)
  useEffect(() => {
    if (!meta.data || meta.data === loadedMeta.current) return
    const first = loadedMeta.current === undefined
    loadedMeta.current = meta.data
    if (!first) void router.invalidate()
  }, [meta.data])

  const failed = meta.isError
    ? meta
    : preferences.isError
      ? preferences
      : me.isError && !me.data
        ? me
        : null
  if (failed) {
    return (
      <Framed>
        <Splash>
          <ErrorAlert error={failed.error} onRetry={() => failed.refetch()} />
        </Splash>
      </Framed>
    )
  }
  if (!meta.data || !preferences.data || !me.data)
    return (
      <Framed>
        <Splash />
      </Framed>
    )
  if (meta.data.apiVersion > SUPPORTED_API_VERSION) {
    return (
      <Framed>
        <UpdateRequired serverVersion={meta.data.apiVersion} />
      </Framed>
    )
  }
  // Before any screen formats a moment.
  setDisplayTimeZone(me.data.timeZone)
  return (
    <MetaContext.Provider value={meta.data}>
      <MeContext.Provider value={me.data}>
        <PreferencesContext.Provider value={preferences.data}>
          <ApplyDisplay />
          <DateFormatScope language={meta.data.language}>
            <RouterProvider
              router={router}
              context={{
                meta: meta.data,
                preferences: preferences.data,
                companyId: info.companyId ?? 0,
                language: meta.data.language
              }}
            />
          </DateFormatScope>
        </PreferencesContext.Provider>
      </MeContext.Provider>
    </MetaContext.Provider>
  )
}

/** The user's zoom and density, on this window while they are signed in. */
function ApplyDisplay(): null {
  useApplyDisplay()
  return null
}

/**
 * The user's date format: set before any screen formats a date, and provided so a
 * change draws them again.
 */
function DateFormatScope({
  language,
  children
}: {
  language: Language
  children: React.ReactNode
}): React.JSX.Element {
  const { dateFormat } = useDisplay()
  applyDateFormat(dateFormat, language)
  return <DateFormatContext.Provider value={dateFormat}>{children}</DateFormatContext.Provider>
}

/** A screen without the app header: the title bar band above it. */
function Framed({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <>
      {/* A table window keeps its native title bar. */}
      {!isTableWindow && <TitleBand />}
      {children}
    </>
  )
}

export default function App(): React.JSX.Element {
  const { state } = useSession()

  // A new sign-in starts on the home screen, not where the last session was.
  useEffect(() => {
    if (state.status === 'signedOut' || state.status === 'noServer') router.history.replace('/')
  }, [state.status])

  if (state.status === 'loading')
    return (
      <Framed>
        <Splash />
      </Framed>
    )
  if (state.status === 'noServer')
    return (
      <Framed>
        <ConnectPage previous={state.previous} />
      </Framed>
    )
  if (state.status === 'signedOut')
    return (
      <Framed>
        <LoginPage />
      </Framed>
    )
  if (state.info.companyId == null)
    return (
      <Framed>
        <CompanyPicker />
      </Framed>
    )
  return <SignedIn />
}
