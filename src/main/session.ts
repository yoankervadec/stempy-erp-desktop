import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  ipcMain,
  type IpcMainInvokeEvent
} from 'electron'
import {
  IPC,
  MAX_CLIPBOARD_CHARS,
  type ApiRequest,
  type ApiResponse,
  type ClipboardContent,
  type BytesResult,
  type DownloadResult,
  type UploadBody,
  MAX_UPLOAD_BYTES,
  isDownloadTarget,
  type LanguageChoice,
  MAX_TIME_ZONE_LENGTH,
  MAX_SERVER_INPUT,
  type SessionInfo,
  type SessionResult
} from '../shared/bridge'
import { deliver } from './download'
import { checkRequest, checkUpload, send, sendFile, type FileAnswer } from './http'
import { log } from './log'
import { clearLocalPreferences, readLocalPreferences, writeLocalPreference } from './preferences'
import { connect, serverInfo } from './server'

/**
 * The signed-in session. The token stays here, in memory: it is never sent to
 * the renderer and never written to disk. Quitting the app signs out.
 */
interface Session {
  token: string
  info: SessionInfo
}

let session: Session | null = null

/** Wire shape of POST /auth/login (API_GUIDE section 4); only what the session keeps. */
interface LoginBody {
  token: string
  expiresAt: string
  /** timeZone is absent on an older server. */
  user: Omit<SessionInfo['user'], 'timeZone'> & { timeZone?: string | null }
  companies: SessionInfo['companies']
  defaultCompanyId: number | null
}

function isLoginBody(body: unknown): body is LoginBody {
  const b = body as LoginBody | null
  return !!b && typeof b.token === 'string' && !!b.user && Array.isArray(b.companies)
}

/**
 * The company a fresh session acts in: the default, else the only working one
 * (the SYSTEM company is for administration, chosen on purpose), else the only
 * one, else none yet.
 */
function initialCompany(body: LoginBody): number | null {
  if (body.defaultCompanyId != null) return body.defaultCompanyId
  const working = body.companies.filter((c) => !c.isSystem)
  if (working.length === 1) return working[0].id
  return body.companies.length === 1 ? body.companies[0].id : null
}

/** The OS's languages, for the server's texts before sign-in (Accept-Language). */
function acceptLanguage(): string {
  return app.getPreferredSystemLanguages().join(', ') || 'fr'
}

function endSession(): void {
  if (!session) return
  log('warn', 'session', `${session.info.user.userNo}: the server ended the session (401)`)
  session = null
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(IPC.sessionEnded)
  }
  sessionChanged()
}

/** Without a session: the answer the server would give, without a round trip. */
const NOT_SIGNED_IN: ApiResponse = {
  status: 401,
  requestId: '',
  etag: null,
  location: null,
  idempotentReplayed: false,
  body: { status: 401, title: 'Unauthorized', code: 'UNAUTHENTICATED' }
}

/** A signed-in call. A 401 means the token is no longer valid: drop it and tell the renderer. */
async function authorized(request: ApiRequest): Promise<ApiResponse> {
  checkRequest(request)
  if (!session) return NOT_SIGNED_IN
  const current = session
  const response = await send(request, {
    token: current.token,
    companyId: current.info.companyId
  })
  if (response.status === 401 && session === current) endSession()
  return response
}

/** A signed-in call whose body is a file (a logo), with the same 401 handling. */
async function authorizedUpload(request: ApiRequest, body: UploadBody): Promise<ApiResponse> {
  checkRequest(request)
  checkUpload(body)
  if (!session) return NOT_SIGNED_IN
  const current = session
  const response = await send(
    request,
    { token: current.token, companyId: current.info.companyId },
    body
  )
  if (response.status === 401 && session === current) endSession()
  return response
}

/** A signed-in call that answers a file, with the same 401 handling. */
async function authorizedFile(request: ApiRequest): Promise<FileAnswer> {
  checkRequest(request)
  if (!session) return { response: NOT_SIGNED_IN }
  const current = session
  const answer = await sendFile(request, {
    token: current.token,
    companyId: current.info.companyId
  })
  if (answer.response.status === 401 && session === current) endSession()
  return answer
}

async function login(userNo: string, password: string): Promise<SessionResult> {
  // A stale token gives 401 even on /auth/login, so it is sent without one.
  const response = await send(
    { method: 'POST', path: '/auth/login', body: { userNo, password } },
    { acceptLanguage: acceptLanguage() }
  )
  if (response.status !== 200 || !isLoginBody(response.body)) {
    log('warn', 'session', `${userNo}: sign-in refused (${response.status})`)
    return { response, session: null }
  }
  const body = response.body
  session = {
    token: body.token,
    info: {
      user: {
        id: body.user.id,
        userNo: body.user.userNo,
        name: body.user.name,
        language: body.user.language,
        timeZone: body.user.timeZone ?? null
      },
      companies: body.companies,
      defaultCompanyId: body.defaultCompanyId,
      companyId: initialCompany(body),
      expiresAt: body.expiresAt
    }
  }
  log(
    'info',
    'session',
    `${body.user.userNo}: signed in, company ${session.info.companyId ?? 'not chosen'}`
  )
  // The token stays in this process.
  return { response: { ...response, body: null }, session: session.info }
}

async function logout(): Promise<void> {
  if (!session) return
  const current = session
  session = null
  log('info', 'session', `${current.info.user.userNo}: signed out`)
  // Best effort: the session is gone on this side whatever the server says.
  await send({ method: 'POST', path: '/auth/logout' }, { token: current.token }).catch(() => {})
}

function setCompany(companyId: number): SessionInfo {
  if (!session) throw new Error('Not signed in')
  if (!session.info.companies.some((c) => c.id === companyId)) {
    throw new Error(`Not one of the user's companies: ${companyId}`)
  }
  session.info = { ...session.info, companyId }
  log('info', 'session', `${session.info.user.userNo}: company ${companyId}`)
  return session.info
}

async function setLanguage(language: LanguageChoice): Promise<SessionResult> {
  const response = await authorized({ method: 'PATCH', path: '/auth/me', body: { language } })
  if (response.status === 200 && session) {
    session.info = { ...session.info, user: { ...session.info.user, language } }
  }
  return { response, session: session?.info ?? null }
}

async function setTimeZone(timeZone: string | null): Promise<SessionResult> {
  const response = await authorized({ method: 'PATCH', path: '/auth/me', body: { timeZone } })
  if (response.status === 200 && session) {
    session.info = { ...session.info, user: { ...session.info.user, timeZone } }
  }
  return { response, session: session?.info ?? null }
}

const sessionListeners: (() => void)[] = []

/** Called after the session changes: signed in or out, another company or language. */
export function onSessionChange(listener: () => void): void {
  sessionListeners.push(listener)
}

function sessionChanged(): void {
  for (const l of sessionListeners) l()
}

/** Who is signed in and where, for "Copy Diagnostics" (never the token). */
export function sessionSummary(): string {
  if (!session) return 'not signed in'
  const { user, companies, companyId, expiresAt } = session.info
  const company = companies.find((c) => c.id === companyId)
  const where = company ? `company ${company.code} (id ${company.id})` : 'no company chosen'
  return `${user.userNo} (id ${user.id}), ${where}, language ${user.language ?? 'company default'}, time zone ${user.timeZone ?? 'company default'}, session until ${expiresAt}`
}

/** Whether someone is signed in. */
export function isSignedIn(): boolean {
  return session !== null
}

/** Only our own renderer may use the bridge. */
export function fromOurRenderer(
  event: IpcMainInvokeEvent,
  isTrusted: (url: string) => boolean
): void {
  const url = event.senderFrame?.url ?? ''
  if (!isTrusted(url)) throw new Error(`IPC from an untrusted frame: ${url}`)
}

export function registerSessionIpc(isTrusted: (url: string) => boolean): void {
  const handle = <A extends unknown[], R>(
    channel: string,
    fn: (...args: A) => R | Promise<R>
  ): void => {
    ipcMain.handle(channel, (event, ...args) => {
      fromOurRenderer(event, isTrusted)
      return fn(...(args as A))
    })
  }
  /** A call that changes the session: the other windows are told once it is done. */
  const handleChange = <A extends unknown[], R>(
    channel: string,
    fn: (...args: A) => R | Promise<R>
  ): void => {
    ipcMain.handle(channel, async (event, ...args) => {
      fromOurRenderer(event, isTrusted)
      const result = await fn(...(args as A))
      sessionChanged()
      for (const window of BrowserWindow.getAllWindows()) {
        if (window.webContents !== event.sender) window.webContents.send(IPC.sessionChanged)
      }
      return result
    })
  }

  handle(IPC.serverGet, () => serverInfo())
  // A session belongs to its server: the server changes only while signed out.
  handleChange(IPC.serverConnect, (input: unknown) => {
    if (typeof input !== 'string' || input.length > MAX_SERVER_INPUT) {
      throw new Error('input must be a short string')
    }
    if (session) throw new Error('Sign out before choosing another server')
    return connect(input)
  })
  handle(IPC.sessionGet, () => session?.info ?? null)
  handleChange(IPC.sessionLogin, (userNo: unknown, password: unknown) => {
    if (typeof userNo !== 'string' || typeof password !== 'string') {
      throw new Error('userNo and password must be strings')
    }
    return login(userNo, password)
  })
  handleChange(IPC.sessionLogout, () => logout())
  handleChange(IPC.sessionSetCompany, (companyId: unknown) => {
    if (typeof companyId !== 'number') throw new Error('companyId must be a number')
    return setCompany(companyId)
  })
  handleChange(IPC.sessionSetLanguage, (language: unknown) => {
    if (language !== 'fr' && language !== 'en' && language !== null) {
      throw new Error('language must be "fr", "en" or null')
    }
    return setLanguage(language)
  })
  handleChange(IPC.sessionSetTimeZone, (timeZone: unknown) => {
    // The server checks the zone itself (422 UNKNOWN_TIME_ZONE).
    if (
      timeZone !== null &&
      (typeof timeZone !== 'string' || timeZone.length > MAX_TIME_ZONE_LENGTH)
    ) {
      throw new Error('timeZone must be a short string or null')
    }
    return setTimeZone(timeZone)
  })
  handle(IPC.apiRequest, (request: unknown) => authorized(request as ApiRequest))
  // The file goes next to the window that asked (its Save dialog), so the event is kept.
  ipcMain.handle(
    IPC.apiDownload,
    async (event, request: unknown, target: unknown): Promise<DownloadResult> => {
      fromOurRenderer(event, isTrusted)
      if (!isDownloadTarget(target)) throw new Error(`Not a download target: ${String(target)}`)
      const answer = await authorizedFile(request as ApiRequest)
      if (!answer.file) return { response: answer.response }
      return {
        response: answer.response,
        ...(await deliver(answer.file, target, event.sender, chromeLanguage()))
      }
    }
  )
  handle(IPC.apiFetchBytes, async (request: unknown): Promise<BytesResult> => {
    const answer = await authorizedFile(request as ApiRequest)
    if (!answer.file) return { response: answer.response }
    if (answer.file.bytes.length > MAX_UPLOAD_BYTES)
      throw new Error('The file is too large to show')
    const { contentType, bytes } = answer.file
    return { response: answer.response, file: { contentType, bytes: new Uint8Array(bytes) } }
  })
  handle(IPC.apiUpload, (request: unknown, body: unknown) =>
    authorizedUpload(request as ApiRequest, body as UploadBody)
  )

  // Local preferences belong to the signed-in user: none without a session.
  const userId = (): number => {
    if (!session) throw new Error('Not signed in')
    return session.info.user.id
  }
  handle(IPC.prefsRead, () => readLocalPreferences(userId()))
  handle(IPC.prefsWrite, (key: unknown, value: unknown) => {
    if (typeof key !== 'string') throw new Error('key must be a string')
    return writeLocalPreference(userId(), key, value)
  })
  handle(IPC.prefsClear, () => clearLocalPreferences(userId()))

  handle(IPC.clipboardWrite, (content: unknown) => {
    const c = content as ClipboardContent | null
    const ok = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_CLIPBOARD_CHARS
    if (!c || !ok(c.text) || (c.html !== undefined && !ok(c.html))) {
      throw new Error('clipboard content must be { text, html? } strings')
    }
    // One item, both formats: a paste takes the richest one it understands.
    const formats: Record<string, string> = { 'text/plain': c.text }
    if (c.html !== undefined) formats['text/html'] = c.html
    return clipboard.write([new ClipboardItem(formats)])
  })
}

/**
 * The language for the main process's own dialogs: the user's choice, else the
 * OS's. (A null choice means the company's default, which only /meta knows.)
 */
export function chromeLanguage(): 'fr' | 'en' {
  const choice = session?.info.user.language
  if (choice) return choice
  return app.getPreferredSystemLanguages()[0]?.startsWith('en') ? 'en' : 'fr'
}
