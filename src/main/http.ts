import { randomUUID } from 'crypto'
import {
  API_METHODS,
  MAX_UPLOAD_BYTES,
  UPLOAD_TYPES,
  type ApiRequest,
  type ApiResponse,
  type UploadBody
} from '../shared/bridge'
import { FILE_TIMEOUT_MS, REQUEST_TIMEOUT_MS } from './config'
import { fileNameFrom } from './fileName'
import { logRequest } from './log'
import { serverUrl } from './server'

/** Headers the main process adds; the renderer cannot set these. */
export interface ServerHeaders {
  token?: string
  companyId?: number | null
  /** Only before sign-in: the server answers in the first of fr / en it finds. */
  acceptLanguage?: string
  /** This computer's workstation key for companyId (deviceKeys.ts), sent as X-Device-Key. */
  deviceKey?: string
}

/** Refuses anything that is not a plain server path, so a request can only reach the chosen server. */
export function checkRequest(request: ApiRequest): void {
  if (!API_METHODS.includes(request.method)) {
    throw new Error(`Method not allowed: ${String(request.method)}`)
  }
  if (request.pos !== undefined && typeof request.pos !== 'boolean') {
    throw new Error('pos must be a boolean')
  }
  const path = request.path
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) {
    throw new Error(`Not a server path: ${String(path)}`)
  }
  // The query string goes in request.query; no "..", backslashes, spaces or control characters.
  if (/[?#\\\s]|\.\./.test(path) || [...path].some((ch) => ch.charCodeAt(0) < 0x20)) {
    throw new Error(`Not a server path: ${path}`)
  }
}

function buildUrl(base: string, request: ApiRequest): string {
  const url = new URL(base + request.path)
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value !== null && value !== undefined) url.searchParams.set(key, String(value))
  }
  return url.toString()
}

/**
 * Why fetch failed. Its own message is a bare "fetch failed"; the cause has the
 * reason, and a refused connection is an AggregateError with an empty message
 * and only a code (ECONNREFUSED).
 */
function reason(e: unknown): string {
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e
  if (!(cause instanceof Error)) return String(cause)
  const code = (cause as Error & { code?: string }).code
  if (e instanceof Error && e.name === 'TimeoutError') return 'timed out'
  return cause.message || code || cause.name
}

/** The error body's code (API_GUIDE section 2), for the log. */
function errorCode(body: unknown): string | undefined {
  const code = (body as { code?: unknown } | null)?.code
  return typeof code === 'string' ? code.slice(0, 80) : undefined
}

/** The request's headers: the server's, then the few the renderer may set. Exported for tests. */
export function headersFor(
  request: ApiRequest,
  server: ServerHeaders,
  requestId: string,
  accept: string
): Record<string, string> {
  const headers: Record<string, string> = { Accept: accept, 'X-Request-Id': requestId }
  if (server.token) headers['Authorization'] = `Bearer ${server.token}`
  if (server.companyId != null) headers['X-Company-Id'] = String(server.companyId)
  // A key belongs to one company: never sent without it.
  if (server.deviceKey && server.companyId != null) headers['X-Device-Key'] = server.deviceKey
  if (server.acceptLanguage) headers['Accept-Language'] = server.acceptLanguage
  if (request.headers?.['If-None-Match'])
    headers['If-None-Match'] = request.headers['If-None-Match']
  if (request.headers?.['Idempotency-Key']) {
    headers['Idempotency-Key'] = request.headers['Idempotency-Key']
  }
  if (request.body !== undefined) headers['Content-Type'] = 'application/json'
  return headers
}

/** What fetch could not do (no answer at all), as an answer with status 0. */
function unreachable(
  request: ApiRequest,
  requestId: string,
  started: number,
  e: unknown,
  base: string | null
): ApiResponse {
  logRequest(request.method, request.path, 0, Date.now() - started, requestId, reason(e))
  return {
    status: 0,
    requestId,
    etag: null,
    location: null,
    idempotentReplayed: false,
    body: null,
    // Name the server tried, so "unreachable" says where (a wrong URL, a stopped server).
    networkError: `${base ?? 'no server chosen'}: ${reason(e)}`
  }
}

function parseJson(text: string): unknown {
  if (text.length === 0) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Refuses a raw body that is not one of the images the server takes, or too large. */
export function checkUpload(body: UploadBody): void {
  if (!body || !UPLOAD_TYPES.includes(body.contentType)) {
    throw new Error(`Upload type not allowed: ${String(body?.contentType)}`)
  }
  if (!(body.bytes instanceof Uint8Array) || body.bytes.length > MAX_UPLOAD_BYTES) {
    throw new Error('Upload body must be bytes, at most 2 MB')
  }
}

/**
 * One call to the server. Never throws for HTTP errors: the status says what happened.
 * With `raw`, the body is that file instead of the request's JSON.
 */
export async function send(
  request: ApiRequest,
  server: ServerHeaders,
  raw?: UploadBody,
  timeoutMs: number = REQUEST_TIMEOUT_MS
): Promise<ApiResponse> {
  checkRequest(request)
  if (raw) checkUpload(raw)
  const requestId = randomUUID()
  const headers = headersFor(request, server, requestId, 'application/json')
  if (raw) headers['Content-Type'] = raw.contentType
  const hasBody = request.body !== undefined

  const started = Date.now()
  const base = serverUrl()
  let res: Response
  try {
    if (!base) throw new Error('no server chosen')
    res = await fetch(buildUrl(base, request), {
      method: request.method,
      headers,
      body: raw ? Buffer.from(raw.bytes) : hasBody ? JSON.stringify(request.body) : undefined,
      // Followed, a redirect could lead to plain http or to another server.
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs)
    })
  } catch (e) {
    return unreachable(request, requestId, started, e, base)
  }

  const body = parseJson(await res.text())
  const answeredId = res.headers.get('X-Request-Id') ?? requestId
  // The path only: a query string or a body may hold what users typed.
  logRequest(
    request.method,
    request.path,
    res.status,
    Date.now() - started,
    answeredId,
    errorCode(body)
  )
  return {
    status: res.status,
    requestId: answeredId,
    etag: res.headers.get('ETag'),
    location: res.headers.get('Location'),
    idempotentReplayed: res.headers.get('Idempotent-Replayed') === 'true',
    body
  }
}

/** A file the server answered: its bytes, its name and type. */
export interface FileAnswer {
  response: ApiResponse
  /** With a 2xx. */
  file?: { name: string; contentType: string; bytes: Buffer }
}

/**
 * A call that answers a file (an export, a PDF). An error answer is read as JSON,
 * as send() does; a 2xx keeps the bytes. Exports take longer than other calls.
 */
export async function sendFile(request: ApiRequest, server: ServerHeaders): Promise<FileAnswer> {
  checkRequest(request)
  const requestId = randomUUID()
  const headers = headersFor(request, server, requestId, '*/*')
  const started = Date.now()
  const base = serverUrl()
  let res: Response
  let bytes: Buffer
  try {
    if (!base) throw new Error('no server chosen')
    res = await fetch(buildUrl(base, request), {
      method: request.method,
      headers,
      body: request.body !== undefined ? JSON.stringify(request.body) : undefined,
      // Followed, a redirect could lead to plain http or to another server.
      redirect: 'error',
      signal: AbortSignal.timeout(FILE_TIMEOUT_MS)
    })
    bytes = Buffer.from(await res.arrayBuffer())
  } catch (e) {
    return { response: unreachable(request, requestId, started, e, base) }
  }
  const ok = res.status >= 200 && res.status < 300
  const body = ok ? null : parseJson(bytes.toString('utf8'))
  const answeredId = res.headers.get('X-Request-Id') ?? requestId
  logRequest(
    request.method,
    request.path,
    res.status,
    Date.now() - started,
    answeredId,
    ok ? `${bytes.length} bytes` : errorCode(body)
  )
  const skipped = res.headers.get('X-Skipped-Ids')
  const response: ApiResponse = {
    status: res.status,
    requestId: answeredId,
    etag: null,
    location: null,
    idempotentReplayed: false,
    body,
    ...(skipped ? { skippedIds: skipped.slice(0, 4000) } : {})
  }
  if (!ok) return { response }
  const name = fileNameFrom(res.headers.get('Content-Disposition')) ?? 'export'
  const contentType = res.headers.get('Content-Type')?.split(';')[0].trim() ?? ''
  return { response, file: { name, contentType, bytes } }
}
