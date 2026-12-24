/**
 * The contract between the renderer and the main process.
 *
 * The main process owns the session token and makes every HTTP call to the
 * server, so the token never reaches the renderer and no CORS setup is needed.
 * The renderer sees the session without its token.
 *
 * Plain data only: everything here crosses the IPC boundary (structured clone).
 */

/** The HTTP methods the renderer may ask for. QUERY is the server's search method. */
export const API_METHODS = ['GET', 'QUERY', 'POST', 'PUT', 'PATCH', 'DELETE'] as const
export type ApiMethod = (typeof API_METHODS)[number]

/** The request headers the renderer may set; the main process adds the rest. */
export interface ApiRequestHeaders {
  'If-None-Match'?: string
  'Idempotency-Key'?: string
}

export interface ApiRequest {
  method: ApiMethod
  /** A path on the server, starting with "/": "/masterdata/products/7". */
  path: string
  /** Appended as a query string; null and undefined values are left out. */
  query?: Record<string, string | number | boolean | null | undefined>
  /** Sent as JSON. */
  body?: unknown
  headers?: ApiRequestHeaders
  /**
   * Sent with the POS session's token instead of the account's (API_GUIDE 13i).
   * Without a POS session it is answered 401 here; a 401 ends the POS session only.
   */
  pos?: boolean
}

export interface ApiResponse {
  /** The HTTP status, or 0 when the server could not be reached. */
  status: number
  /** The X-Request-Id this request was sent with (the server echoes it). */
  requestId: string
  etag: string | null
  location: string | null
  idempotentReplayed: boolean
  /** Parsed JSON, or null (204, 304, an empty body). */
  body: unknown
  /** With status 0: why the server could not be reached. */
  networkError?: string
  /** X-Skipped-Ids of a bulk print: "13:NOT_FOUND, 14:NOT_FOUND" (the ids left out, and why). */
  skippedIds?: string
}

/**
 * Where a downloaded file goes: "save" asks where (a Save dialog), "open" writes
 * it to a temporary folder and opens it in its app (Excel), "preview" shows a PDF
 * in a window of its own (Chromium's viewer: print, save).
 */
export type DownloadTarget = 'save' | 'open' | 'preview'

export function isDownloadTarget(v: unknown): v is DownloadTarget {
  return v === 'save' || v === 'open' || v === 'preview'
}

/** The images the server takes as a raw body (a company's logo). */
export const UPLOAD_TYPES = ['image/png', 'image/jpeg'] as const
export type UploadType = (typeof UPLOAD_TYPES)[number]

/** A raw body may not be larger (the server's own limits are lower). */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024

/** A raw request body: a file's bytes and their type. */
export interface UploadBody {
  contentType: UploadType
  bytes: Uint8Array
}

/** A small file the renderer shows itself (a logo), at most MAX_UPLOAD_BYTES. */
export interface BytesResult {
  response: ApiResponse
  /** With a 2xx. */
  file?: { contentType: string; bytes: Uint8Array }
}

/** A file the server answered (an export): what became of it. */
export interface DownloadResult {
  /** The server's answer; on success its body is null (the file stayed in the main process). */
  response: ApiResponse
  /** With a 2xx: saved, opened (or previewed), or the Save dialog was cancelled. */
  outcome?: 'saved' | 'opened' | 'canceled'
  /** The file's name, from Content-Disposition. */
  fileName?: string
  /** With "open": the system could not open the file (no app for it), and why. */
  openError?: string
}

/** The user's own language choice; null means "each company's default". */
export type LanguageChoice = 'fr' | 'en' | null

/** The user's own IANA time zone ("America/Vancouver"); null means "each company's". */
export type TimeZoneChoice = string | null

/** Long enough for any IANA region id. */
export const MAX_TIME_ZONE_LENGTH = 64

/** The login answer, without its token, plus the company this session acts in. */
export interface SessionInfo {
  user: {
    id: number
    userNo: string
    name: string
    language: LanguageChoice
    timeZone: TimeZoneChoice
  }
  /** isSystem: the SYSTEM company, for administration only, not a working company (absent on an older server). */
  companies: {
    id: number
    code: string
    description: string | null
    isSystem?: boolean
    /** The user is an enabled store account there, of that store (absent otherwise). */
    storeAccount?: { siteId: number }
  }[]
  defaultCompanyId: number | null
  /** Sent as X-Company-Id. Null until one is chosen (several companies, no default). */
  companyId: number | null
  expiresAt: string
}

/** The app's own updates (src/main/updater.ts): downloaded in the background, installed on restart. */
export type UpdateState =
  /** Nothing new, not checked yet, or updates are off (development). */
  | { status: 'idle' }
  | { status: 'downloading'; version: string }
  /** Downloaded: installed on the next restart or quit. */
  | { status: 'ready'; version: string }

/** The server this installation talks to, chosen at first launch (see src/main/server.ts). */
export interface ServerInfo {
  /** Its base address, e.g. https://company-a.lesconstructionssapete.com. */
  url: string
}

/** Why a server could not be chosen. */
export type ConnectFailure =
  /** Not a company code or a web address. */
  | 'invalid'
  /** http:// to a server outside the local network: the password would travel in clear. */
  | 'insecure'
  /** A company code no Stempy server answers for. */
  | 'unknownCode'
  /** No answer at that address (offline, wrong address, server stopped). */
  | 'unreachable'
  /** Something answered, but not a Stempy server. */
  | 'notStempy'

/** server.connect(): the server now chosen, or why not. */
export type ConnectResult =
  | { server: ServerInfo; failure?: undefined }
  | {
      server: null
      failure: ConnectFailure
      /** The address tried, for the message. */ url?: string
    }

/** What the user may type: a company code or an address. */
export const MAX_SERVER_INPUT = 300

/** Login, language or time zone change: the server's answer, and the session when it succeeded. */
export interface SessionResult {
  response: ApiResponse
  session: SessionInfo | null
}

/** A server path the renderer names (an action's) may not be longer. */
export const MAX_PATH_LENGTH = 2000

/**
 * workstation.pair(): the server's answer, its body the workstation row alone (the
 * device key stays in the main process); or why this computer cannot be paired:
 * it has no secure storage (the OS keychain) to keep the key in.
 */
export type PairResult =
  { response: ApiResponse; failure?: undefined } | { failure: 'noSecureStorage' }

/** This computer's workstation in the session's company, as GET .../current last answered. */
export interface CurrentWorkstation {
  id: number
  code: string
  /** The store it stands in; the POS opens only on a workstation with one. */
  siteId: number | null
  isEnabled: boolean
}

/**
 * Whether the session's user runs a till on this computer: a store account, on an
 * enabled workstation of its store. A hint, to offer the POS: the server checks it
 * all again at the PIN (API_GUIDE 13i).
 */
export function isStoreTill(
  info: Pick<SessionInfo, 'companies' | 'companyId'>,
  workstation: CurrentWorkstation | null
): boolean {
  const store = info.companies.find((c) => c.id === info.companyId)?.storeAccount
  return !!store && !!workstation?.isEnabled && workstation.siteId === store.siteId
}

/** The drawer's kick, slips and reports (API_GUIDE 13k), by method. */
const DRAWER_PRINTS = {
  POST: /^\/pos\/drawer\/(open|drops|paid-ins|paid-outs|no-sales|close|close\/kick)$/,
  GET: /^\/pos\/drawer\/(x-report|last-report)$/
}

/**
 * The routes that answer a receipt printer's job (`escpos` and `printer`,
 * API_GUIDE 13n, 13k, 13h): only these may print, and only to the printer the server
 * names. The test page goes with the account's token, the others with the POS's.
 */
export function isPrintRequest(request: ApiRequest): boolean {
  if (typeof request?.path !== 'string') return false
  const { method, path, pos } = request
  if (method === 'GET') return pos === true && DRAWER_PRINTS.GET.test(path)
  if (method !== 'POST') return false
  if (path === '/devices/workstations/current/test-print') return pos !== true
  return (
    pos === true &&
    (/^\/pos\/carts\/\d{1,18}\/receipts$/.test(path) || DRAWER_PRINTS.POST.test(path))
  )
}

/** What became of a print job the server answered. */
export type PrintOutcome =
  /** Handed on: queued with lp (`queue`) or written to the printer (`address`). */
  | { status: 'printed'; via: 'queue' | 'address'; target: string }
  /** The workstation has no receipt printer: show `plain`. */
  | { status: 'noPrinter' }
  /** There was nothing to send: a cash drawer opened by hand. */
  | { status: 'nothing' }
  /** The queue or the printer refused it; `error` is lp's stderr or the connection's. */
  | { status: 'failed'; target: string; error: string }

/** printer.print(): the server's answer (its `escpos` left out) and, with a 2xx, the print's outcome. */
export interface PrintResult {
  response: ApiResponse
  print?: PrintOutcome
}

/** A POS session (API_GUIDE 13i): POST /pos/sign-in's answer without its token. */
export interface PosSessionInfo {
  expiresAt: string
  idleTimeoutSeconds: number
  employee: {
    id: number
    employeeNo: string
    name: string
    posRole: { id: number; code: string; name: string } | null
  }
  workstation: { id: number; code: string }
  store: { id: number; code: string; name: string }
  companyId: number
}

/** pos.signIn(): the server's answer (its body null on success), and the POS session opened. */
export interface PosSignInResult {
  response: ApiResponse
  pos: PosSessionInfo | null
}

/** A staff ID or a PIN may not be longer (the server's are much shorter). */
export const MAX_POS_INPUT = 100

/** A user's preferences by key: plain JSON values the client alone reads (docs/PREFERENCES.md). */
export type PreferenceItems = Record<string, unknown>

/** Keys: letters, digits and . _ : - @, up to 100 characters. */
export function isPreferenceKey(key: unknown): key is string {
  return typeof key === 'string' && /^[A-Za-z0-9._:@-]{1,100}$/.test(key)
}

/** A preference's value, as JSON, may not be longer. */
export const MAX_PREFERENCE_BYTES = 64 * 1024

/** What is copied: a formatted version (HTML) and a plain one (text). */
export interface ClipboardContent {
  text: string
  html?: string
}

/** A copy may not be longer, per format (characters). */
export const MAX_CLIPBOARD_CHARS = 20 * 1024 * 1024

/**
 * The kinds of window: the main one; another full app window; a list alone (its
 * table, search and filters, nothing else).
 */
export type WindowKind = 'main' | 'app' | 'table'

/** A route the renderer may open a window on: "/r/customer", "/reports/x?from=...". */
export function isWindowPath(path: unknown): path is string {
  return typeof path === 'string' && path.length <= 2000 && /^\/[A-Za-z0-9/_.~%?=&+:-]*$/.test(path)
}

/**
 * What an application menu item asks the window in front to do. "page:<id>" runs
 * the page's command with that id (filters, refresh, copyLink...).
 */
export type MenuCommand =
  | 'commandBar'
  | 'home'
  | 'back'
  | 'forward'
  | 'display'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomReset'
  | 'pinMenu'
  | 'customizeMenu'
  | 'changePassword'
  | 'signOut'
  /** Help: the cheatsheets. */
  | 'shortcuts'
  | 'filterSyntax'
  /** Help > Copy Diagnostics was done by the main process: say so. */
  | 'diagnosticsCopied'
  /** File > Close (Cmd+W) over a record, dialog or the command bar: close the front one. */
  | 'closeFront'
  | `page:${string}`

/**
 * What a window tells the main process about itself, for "Copy Diagnostics"
 * (the main process reads the page from the window's URL). Never user data.
 */
export interface DiagnosticsContext {
  apiVersion: number | null
  language: string | null
  /** The company's code, as /meta names it. */
  company: string | null
  zoom: number
  density: string
}

/** Short texts only: what a window may say about itself, and a note on a copy. */
export const MAX_DIAGNOSTICS_NOTE = 4000

export function isDiagnosticsContext(v: unknown): v is DiagnosticsContext {
  const c = v as DiagnosticsContext | null
  const shortOrNull = (x: unknown): boolean =>
    x === null || (typeof x === 'string' && x.length <= 100)
  return (
    !!c &&
    (c.apiVersion === null || typeof c.apiVersion === 'number') &&
    shortOrNull(c.language) &&
    shortOrNull(c.company) &&
    typeof c.zoom === 'number' &&
    typeof c.density === 'string' &&
    c.density.length <= 40
  )
}

/** What the preload script exposes as `window.stempy`. */
export interface StempyBridge {
  /** The server this installation talks to. */
  server: {
    /** The chosen server, or null before the first one is chosen. */
    get(): Promise<ServerInfo | null>
    /**
     * Resolves a company code or an address, checks that a Stempy server answers
     * there, and keeps it. Only while signed out; the other windows are told.
     */
    connect(input: string): Promise<ConnectResult>
  }
  session: {
    /** The current session, or null when signed out. Survives a renderer reload. */
    get(): Promise<SessionInfo | null>
    /**
     * Signs in. staySignedIn: the token is kept (encrypted) for the next launches on
     * this server; otherwise one kept from before is forgotten.
     */
    login(userNo: string, password: string, staySignedIn?: boolean): Promise<SessionResult>
    /** Whether this computer can keep a session (it has a secure keychain). */
    canStaySignedIn(): Promise<boolean>
    /** The user's companies read again (GET /auth/session); the session otherwise unchanged. */
    refreshCompanies(): Promise<SessionInfo | null>
    logout(): Promise<void>
    /** Choose the company every later request acts in. */
    setCompany(companyId: number): Promise<SessionInfo>
    /** PATCH /auth/me { language }. */
    setLanguage(language: LanguageChoice): Promise<SessionResult>
    /** PATCH /auth/me { timeZone }. */
    setTimeZone(timeZone: TimeZoneChoice): Promise<SessionResult>
    /** Called when the server ends the session (any 401). Returns an unsubscribe. */
    onEnded(listener: () => void): () => void
    /**
     * Called when another window changed the session (company, language, time zone, sign-in
     * or sign-out): this window reads it again. Returns an unsubscribe.
     */
    onChanged(listener: () => void): () => void
  }
  /** The app's own updates. */
  updates: {
    get(): Promise<UpdateState>
    /** Called whenever the state changes. Returns an unsubscribe. */
    onChanged(listener: (state: UpdateState) => void): () => void
    /** Checks now, quietly (the answer comes through onChanged). */
    check(): Promise<void>
    /** Quits, installs the downloaded update and starts the new version. */
    install(): Promise<void>
  }
  /** Other windows of the app, sharing this session. */
  window: {
    open(path: string, kind: Exclude<WindowKind, 'main'>): Promise<void>
    /** A table window: kept above the other windows, or not (the user's pin). */
    setOnTop(onTop: boolean): void
    /**
     * Whether a record, a dialog or the command bar is open in this window: File > Close
     * (Cmd+W) closes the front one of them, not the window.
     */
    setLayerOpen(open: boolean): void
  }
  /** How this window draws the app. */
  display: {
    /** The page's zoom (1 = 100 %), from the user's display settings. */
    setZoom(factor: number): void
  }
  /** The application menu's items, for this window when it is in front. */
  menu: {
    onCommand(listener: (command: MenuCommand) => void): () => void
  }
  api: {
    request(request: ApiRequest): Promise<ApiResponse>
    /**
     * A call that answers a file (an export): the main process keeps the bytes and
     * saves or opens the file. An error answer comes back as from request().
     */
    download(request: ApiRequest, target: DownloadTarget): Promise<DownloadResult>
    /** A small file's bytes, for the renderer to show (a logo image). */
    fetchBytes(request: ApiRequest): Promise<BytesResult>
    /** A call whose body is a file (PUT a logo); it answers JSON as request() does. */
    upload(request: ApiRequest, body: UploadBody): Promise<ApiResponse>
  }
  /** This computer as a workstation of the company (API_GUIDE 13h). */
  workstation: {
    /**
     * Pairs this computer to the workstation: `path` is the row's pair action,
     * its id filled in, `version` the row's. The main process sends what it alone
     * knows (install id, host, platform, app version), keeps the device key and
     * sends it as X-Device-Key on the company's requests from then on.
     */
    pair(path: string, version: number): Promise<PairResult>
    /**
     * The workstation this computer is paired to in the session's company, once
     * read at sign-in or on a company switch; null when not paired (or not known).
     */
    current(): Promise<CurrentWorkstation | null>
    /**
     * Called when what current() answers changed (paired, unpaired, its store or
     * enabled changed by a save here). Returns an unsubscribe.
     */
    onChanged(listener: () => void): () => void
  }
  /** The receipt printer (API_GUIDE 13n): the main process hands the server's bytes on. */
  printer: {
    /**
     * A print route (isPrintRequest): the main process sends it, then the answer's
     * `escpos` to the answer's `printer`. The bytes stay in the main process.
     */
    print(request: ApiRequest): Promise<PrintResult>
  }
  /**
   * The POS session (API_GUIDE 13i): an employee signed in with staff ID and PIN,
   * under the account's session, on this paired workstation. Its token stays in
   * the main process; api.request({ pos: true }) is sent with it.
   */
  pos: {
    /** The POS session open on this computer, or null. */
    get(): Promise<PosSessionInfo | null>
    /** POST /pos/sign-in. The PIN is neither kept nor logged. */
    signIn(employeeNo: string, pin: string): Promise<PosSignInResult>
    /** POST /pos/sign-out ("Switch cashier"); the account stays signed in. */
    signOut(): Promise<void>
    /** Called when the server ends the POS session (a 401 on a POS request). Returns an unsubscribe. */
    onEnded(listener: () => void): () => void
    /**
     * Whether the window should open on the POS: true once per sign-in or launch,
     * for a store account on its till, or when the launch restored a POS session.
     */
    openAtLaunch(): Promise<boolean>
  }
  /**
   * The signed-in user's preferences kept on this machine, while the server does
   * not store them (its GET /auth/me/preferences answers 404).
   */
  localPreferences: {
    read(): Promise<PreferenceItems>
    /** Sets one key; undefined removes it. */
    write(key: string, value: unknown): Promise<void>
    /** Drops them all, once they are on the server. */
    clear(): Promise<void>
  }
  /** The system clipboard, written by the main process (no renderer permission needed). */
  clipboard: {
    write(content: ClipboardContent): Promise<void>
  }
  /** The app's log and "Copy Diagnostics". */
  diagnostics: {
    /** This window's state, sent again whenever it changes; null once signed out. */
    setContext(context: DiagnosticsContext | null): void
    /**
     * Copies the diagnostics (app, system, server, session, windows, last failed
     * requests, last log lines) to the clipboard. A note (an error shown on screen)
     * goes first.
     */
    copy(note?: string): Promise<void>
  }
}

/** IPC channel names. */
export const IPC = {
  serverGet: 'stempy:server:get',
  serverConnect: 'stempy:server:connect',
  sessionGet: 'stempy:session:get',
  sessionLogin: 'stempy:session:login',
  sessionCanStaySignedIn: 'stempy:session:canStaySignedIn',
  sessionRefreshCompanies: 'stempy:session:refreshCompanies',
  sessionLogout: 'stempy:session:logout',
  sessionSetCompany: 'stempy:session:setCompany',
  sessionSetLanguage: 'stempy:session:setLanguage',
  sessionSetTimeZone: 'stempy:session:setTimeZone',
  sessionEnded: 'stempy:session:ended',
  apiRequest: 'stempy:api:request',
  apiDownload: 'stempy:api:download',
  apiFetchBytes: 'stempy:api:fetchBytes',
  apiUpload: 'stempy:api:upload',
  workstationPair: 'stempy:workstation:pair',
  workstationCurrent: 'stempy:workstation:current',
  workstationChanged: 'stempy:workstation:changed',
  printerPrint: 'stempy:printer:print',
  posGet: 'stempy:pos:get',
  posSignIn: 'stempy:pos:signIn',
  posSignOut: 'stempy:pos:signOut',
  posEnded: 'stempy:pos:ended',
  posOpenAtLaunch: 'stempy:pos:openAtLaunch',
  prefsRead: 'stempy:prefs:read',
  prefsWrite: 'stempy:prefs:write',
  prefsClear: 'stempy:prefs:clear',
  clipboardWrite: 'stempy:clipboard:write',
  sessionChanged: 'stempy:session:changed',
  windowOpen: 'stempy:window:open',
  windowOnTop: 'stempy:window:onTop',
  windowLayer: 'stempy:window:layer',
  updatesGet: 'stempy:updates:get',
  updatesChanged: 'stempy:updates:changed',
  updatesCheck: 'stempy:updates:check',
  updatesInstall: 'stempy:updates:install',
  menuCommand: 'stempy:menu:command',
  displayZoom: 'stempy:display:zoom',
  diagnosticsContext: 'stempy:diagnostics:context',
  diagnosticsCopy: 'stempy:diagnostics:copy'
} as const
