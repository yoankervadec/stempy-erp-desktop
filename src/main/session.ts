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
  type PairResult,
  type SessionInfo,
  type SessionResult,
  MAX_PATH_LENGTH
} from '../shared/bridge'
import { hostname } from 'os'
import { canKeepDeviceKeys, deviceKeyFor, dropDeviceKey, keepDeviceKey } from './deviceKeys'
import { deliver } from './download'
import {
  checkRequest,
  checkUpload,
  send,
  sendFile,
  type FileAnswer,
  type ServerHeaders
} from './http'
import { log } from './log'
import { installId } from './machine'
import { clearLocalPreferences, readLocalPreferences, writeLocalPreference } from './preferences'
import { connect, serverInfo, serverUrl } from './server'
import { canKeepSession, dropAccountToken, keepAccountToken, keptAccountToken } from './keptSession'

/**
 * The signed-in session. The token stays here, in memory: it is never sent to
 * the renderer and never written to disk. Quitting the app signs out.
 */
interface Session {
  token: string
  info: SessionInfo
}

let session: Session | null = null

/** The server's paths for this computer's workstation (API_GUIDE 13h). */
const CURRENT_WORKSTATION = '/devices/workstations/current'

/** This computer's workstation in the session's company, as GET .../current last answered. */
export interface CurrentWorkstation {
  id: number
  code: string
  siteId: number | null
  isEnabled: boolean
}

/** Null: not paired in that company, or not read yet (no key: nothing to read). */
let workstation: { companyId: number; row: CurrentWorkstation | null } | null = null

/** The workstation this computer is paired to in the session's company, if known (session 5). */
export function currentWorkstation(): CurrentWorkstation | null {
  return workstation && workstation.companyId === session?.info.companyId ? workstation.row : null
}

/** What the main process adds to a signed-in call: the token, the company, the device key. */
function headersOf(current: Session): ServerHeaders {
  const companyId = current.info.companyId
  return { token: current.token, companyId, deviceKey: deviceKeyFor(companyId) }
}

function isRow(body: unknown): body is Record<string, unknown> & { id: number; code: string } {
  const b = body as { id?: unknown; code?: unknown } | null
  return !!b && typeof b.id === 'number' && typeof b.code === 'string'
}

function errorCodeOf(body: unknown): unknown {
  return (body as { code?: unknown } | null)?.code
}

/**
 * What GET .../current says about the key: the row it is paired to, or (404
 * DEVICE_NOT_PAIRED) that the server no longer knows it, so it is dropped. A 403
 * DEVICE_NOT_PAIRED comes from the POS routes only and changes nothing here.
 */
async function noteCurrent(companyId: number | null, response: ApiResponse): Promise<void> {
  if (companyId === null) return
  if (response.status === 200 && isRow(response.body)) {
    const b = response.body
    workstation = {
      companyId,
      row: {
        id: b.id,
        code: b.code,
        siteId: typeof b.siteId === 'number' ? b.siteId : null,
        isEnabled: b.isEnabled !== false
      }
    }
  } else if (response.status === 404 && errorCodeOf(response.body) === 'DEVICE_NOT_PAIRED') {
    workstation = { companyId, row: null }
    await dropDeviceKey(companyId)
  }
}

/**
 * Reads this computer's workstation in the session's company, at sign-in and on a
 * company switch. Without a key there is nothing to ask. Never fails.
 */
async function refreshWorkstation(): Promise<void> {
  const companyId = session?.info.companyId ?? null
  workstation = null
  if (companyId === null || !session) return
  const company = session.info.companies.find((c) => c.id === companyId)
  if (company?.isSystem || deviceKeyFor(companyId) === undefined) {
    workstation = { companyId, row: null }
    return
  }
  await authorized({ method: 'GET', path: CURRENT_WORKSTATION }).catch(() => undefined)
}

/** The platform the server knows: this app is built for macOS and Windows only. */
function platform(): 'mac' | 'win' {
  return process.platform === 'win32' ? 'win' : 'mac'
}

/**
 * Pairs this computer to a workstation: POST {path} with what only the main
 * process knows, keeps the device key it answers, and gives the renderer the row
 * alone. `path` is the action's, its id filled in (".../7/pair").
 */
async function pairWorkstation(path: string, version: number): Promise<PairResult> {
  const request: ApiRequest = {
    method: 'POST',
    path,
    body: {
      version,
      installId: installId(),
      host: hostname().slice(0, 255),
      platform: platform(),
      clientVersion: app.getVersion().slice(0, 50)
    }
  }
  checkRequest(request)
  if (!session) return { response: NOT_SIGNED_IN }
  const companyId = session.info.companyId
  if (companyId === null) throw new Error('No company chosen')
  // Paired without a place to keep the key, the computer would be paired to nothing.
  if (!canKeepDeviceKeys()) {
    log('warn', 'device', 'pairing refused here: no secure storage on this computer')
    return { failure: 'noSecureStorage' }
  }
  const response = await authorized(request)
  const body = response.body as { deviceKey?: unknown; workstation?: unknown } | null
  if (response.status !== 200 || typeof body?.deviceKey !== 'string') return { response }
  await keepDeviceKey(companyId, body.deviceKey)
  await noteCurrent(companyId, { ...response, body: body.workstation })
  // The key stays in this process.
  return { response: { ...response, body: body.workstation ?? null } }
}

/** For "Copy Diagnostics": paired or not in the session's company, never the key. */
export function workstationSummary(): string {
  const companyId = session?.info.companyId ?? null
  if (companyId === null) return 'no company chosen'
  const row = currentWorkstation()
  if (row) return `yes, workstation ${row.code} (id ${row.id})${row.isEnabled ? '' : ', disabled'}`
  if (deviceKeyFor(companyId) !== undefined) return 'a key is kept, its workstation not read yet'
  return 'no'
}

/**
 * Wire shape of POST /auth/login and GET /auth/session (API_GUIDE section 4): the
 * same, without the token for the second; only what the session keeps.
 */
interface SessionBody {
  expiresAt: string
  /** timeZone is absent on an older server. */
  user: Omit<SessionInfo['user'], 'timeZone'> & { timeZone?: string | null }
  companies: SessionInfo['companies']
  defaultCompanyId: number | null
}

interface LoginBody extends SessionBody {
  token: string
}

function isSessionBody(body: unknown): body is SessionBody {
  const b = body as SessionBody | null
  return !!b && !!b.user && Array.isArray(b.companies)
}

function isLoginBody(body: unknown): body is LoginBody {
  return isSessionBody(body) && typeof (body as LoginBody).token === 'string'
}

/** The session the renderer sees, from a login or session answer, in that company. */
function infoFrom(body: SessionBody, companyId: number | null): SessionInfo {
  return {
    user: {
      id: body.user.id,
      userNo: body.user.userNo,
      name: body.user.name,
      language: body.user.language,
      timeZone: body.user.timeZone ?? null
    },
    companies: body.companies,
    defaultCompanyId: body.defaultCompanyId,
    companyId,
    expiresAt: body.expiresAt
  }
}

/**
 * The company a fresh session acts in: the default, else the only working one
 * (the SYSTEM company is for administration, chosen on purpose), else the only
 * one, else none yet.
 */
function initialCompany(body: SessionBody): number | null {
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
  void dropAccountToken(serverUrl())
  workstation = null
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
  const response = await send(request, headersOf(current))
  if (response.status === 401 && session === current) endSession()
  if (request.method === 'GET' && request.path === CURRENT_WORKSTATION && session === current) {
    await noteCurrent(current.info.companyId, response)
  }
  return response
}

/** A signed-in call whose body is a file (a logo), with the same 401 handling. */
async function authorizedUpload(request: ApiRequest, body: UploadBody): Promise<ApiResponse> {
  checkRequest(request)
  checkUpload(body)
  if (!session) return NOT_SIGNED_IN
  const current = session
  const response = await send(request, headersOf(current), body)
  if (response.status === 401 && session === current) endSession()
  return response
}

/** A signed-in call that answers a file, with the same 401 handling. */
async function authorizedFile(request: ApiRequest): Promise<FileAnswer> {
  checkRequest(request)
  if (!session) return { response: NOT_SIGNED_IN }
  const current = session
  const answer = await sendFile(request, headersOf(current))
  if (answer.response.status === 401 && session === current) endSession()
  return answer
}

async function login(
  userNo: string,
  password: string,
  staySignedIn: boolean
): Promise<SessionResult> {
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
  session = { token: body.token, info: infoFrom(body, initialCompany(body)) }
  // Kept, or a token kept from before (another user, an earlier sign-in) forgotten.
  const server = serverUrl()
  if (server && staySignedIn) await keepAccountToken(server, body.token)
  else await dropAccountToken(server)
  log(
    'info',
    'session',
    `${body.user.userNo}: signed in, company ${session.info.companyId ?? 'not chosen'}`
  )
  void refreshWorkstation()
  // The token stays in this process.
  return { response: { ...response, body: null }, session: session.info }
}

async function logout(): Promise<void> {
  if (!session) return
  const current = session
  session = null
  workstation = null
  log('info', 'session', `${current.info.user.userNo}: signed out`)
  await dropAccountToken(serverUrl())
  // Best effort: the session is gone on this side whatever the server says.
  await send({ method: 'POST', path: '/auth/logout' }, { token: current.token }).catch(() => {})
}

/** A restore at launch waits no longer for the server: the sign-in form is behind it. */
const RESTORE_TIMEOUT_MS = 10_000

let restoring: Promise<void> | null = null

/**
 * "Stay signed in": at launch, the token kept for this server, checked with GET
 * /auth/session (the login answer without the token). A 401 means it ended:
 * forgotten, the sign-in form shows. Without an answer (offline) it is kept for
 * the next launch, and the form shows. Called once, before any window asks.
 */
export function restoreSession(): Promise<void> {
  restoring ??= (async () => {
    const server = serverUrl()
    const token = keptAccountToken(server)
    if (!token) return
    const response = await send(
      { method: 'GET', path: '/auth/session' },
      { token },
      undefined,
      RESTORE_TIMEOUT_MS
    )
    if (response.status === 401) {
      log('info', 'session', 'the kept session has ended')
      await dropAccountToken(server)
      return
    }
    if (response.status !== 200 || !isSessionBody(response.body)) {
      log('warn', 'session', `the kept session was not restored (${response.status})`)
      return
    }
    // Only if no one signed in meanwhile (the form shows while this waits).
    if (session) return
    const body = response.body
    session = { token, info: infoFrom(body, initialCompany(body)) }
    log(
      'info',
      'session',
      `${body.user.userNo}: session restored, company ${session.info.companyId ?? 'not chosen'}`
    )
    void refreshWorkstation()
    sessionChanged()
  })().catch((e: unknown) => log('error', 'session', `restore failed: ${String(e)}`))
  return restoring
}

/**
 * The user's companies as they are now (GET /auth/session): one created since the
 * sign-in shows without signing in again. The session is otherwise unchanged.
 */
async function refreshCompanies(): Promise<SessionInfo | null> {
  const response = await authorized({ method: 'GET', path: '/auth/session' })
  if (response.status !== 200 || !isSessionBody(response.body) || !session) {
    return session?.info ?? null
  }
  const body = response.body
  session.info = {
    ...session.info,
    companies: body.companies,
    defaultCompanyId: body.defaultCompanyId,
    expiresAt: body.expiresAt
  }
  return session.info
}

function setCompany(companyId: number): SessionInfo {
  if (!session) throw new Error('Not signed in')
  if (!session.info.companies.some((c) => c.id === companyId)) {
    throw new Error(`Not one of the user's companies: ${companyId}`)
  }
  session.info = { ...session.info, companyId }
  log('info', 'session', `${session.info.user.userNo}: company ${companyId}`)
  void refreshWorkstation()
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
  handleChange(IPC.serverConnect, async (input: unknown) => {
    if (typeof input !== 'string' || input.length > MAX_SERVER_INPUT) {
      throw new Error('input must be a short string')
    }
    if (session) throw new Error('Sign out before choosing another server')
    const before = serverUrl()
    const result = await connect(input)
    // A session kept for the server left behind is not used again.
    if (result.server && result.server.url !== before) await dropAccountToken(before)
    return result
  })
  // A window opened at launch waits for the kept session to be checked.
  handle(IPC.sessionGet, async () => {
    await restoreSession()
    return session?.info ?? null
  })
  handle(IPC.sessionCanStaySignedIn, () => canKeepSession())
  handle(IPC.sessionRefreshCompanies, () => refreshCompanies())
  handleChange(IPC.sessionLogin, (userNo: unknown, password: unknown, staySignedIn: unknown) => {
    if (typeof userNo !== 'string' || typeof password !== 'string') {
      throw new Error('userNo and password must be strings')
    }
    return login(userNo, password, staySignedIn === true)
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
  handle(IPC.workstationPair, (path: unknown, version: unknown) => {
    if (typeof path !== 'string' || path.length > MAX_PATH_LENGTH || !/\/pair$/.test(path)) {
      throw new Error('path must be a workstation pair path')
    }
    if (typeof version !== 'number' || !Number.isInteger(version)) {
      throw new Error('version must be an integer')
    }
    return pairWorkstation(path, version)
  })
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
