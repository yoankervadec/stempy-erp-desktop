import { createContext, useContext } from 'react'
import type {
  ConnectResult,
  LanguageChoice,
  ServerInfo,
  SessionInfo,
  TimeZoneChoice
} from '../../../src/shared/bridge'
import type { ApiError } from '../api/client'

export type SessionState =
  | { status: 'loading' }
  /** No server chosen yet, or the user is choosing another (previous: the one to go back to). */
  | { status: 'noServer'; previous: ServerInfo | null }
  | { status: 'signedOut'; server: ServerInfo }
  | { status: 'signedIn'; info: SessionInfo }

export interface SessionApi {
  state: SessionState
  /** Chooses the server (a company code or an address); signed out only. */
  connect(input: string): Promise<ConnectResult>
  /** From the sign-in form: back to choosing a server. */
  changeServer(): void
  /** Leaves the server choice for the one already chosen. */
  cancelChangeServer(): void
  /** Resolves with the error to show, or null when signed in. staySignedIn: kept across launches. */
  login(userNo: string, password: string, staySignedIn?: boolean): Promise<ApiError | null>
  /** Reads the user's companies again (one created since the sign-in); nothing else changes. */
  refreshCompanies(): Promise<void>
  logout(): Promise<void>
  setCompany(companyId: number): Promise<void>
  /** Throws the ApiError when the server refuses. */
  setLanguage(language: LanguageChoice): Promise<void>
  /** Throws the ApiError when the server refuses (422 UNKNOWN_TIME_ZONE). */
  setTimeZone(timeZone: TimeZoneChoice): Promise<void>
}

/** Provided by SessionProvider. */
export const SessionContext = createContext<SessionApi | null>(null)

export function useSession(): SessionApi {
  const api = useContext(SessionContext)
  if (!api) throw new Error('useSession outside SessionProvider')
  return api
}

/** For screens that only show when signed in. */
export function useSessionInfo(): SessionInfo {
  const { state } = useSession()
  if (state.status !== 'signedIn') throw new Error('useSessionInfo while signed out')
  return state.info
}

/** A server's address as people read it: its host (and path), without https://. */
export function serverLabel(server: ServerInfo): string {
  return server.url.replace(/^https:\/\//, '')
}
