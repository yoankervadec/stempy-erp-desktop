import { serverUrl } from './app'

/**
 * The server's API from the tests themselves (Node's fetch), to set up and check
 * what the app is then driven through. Not the app's own bridge.
 */

export type Json = Record<string, unknown>

/** One request to the server; a refusal fails the setup with the server's answer. */
export async function call(
  token: string | null,
  method: string,
  path: string,
  body?: unknown
): Promise<Json> {
  const res = await fetch(`${serverUrl()}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`)
  return text ? (JSON.parse(text) as Json) : {}
}

export async function signIn(userNo: string, password: string): Promise<string> {
  return (await call(null, 'POST', '/auth/login', { userNo, password })).token as string
}

/** The first row where `field` equals `value`, or null. */
export async function findOne(
  token: string,
  path: string,
  field: string,
  value: unknown
): Promise<Json | null> {
  const page = await call(token, 'QUERY', path, {
    where: { field, op: 'equals', value },
    page: { limit: 1 }
  })
  return (page.data as Json[])[0] ?? null
}

/** Creates the row, or brings the existing one (found by `key`) to these values. */
export async function upsert(
  token: string,
  path: string,
  key: string,
  values: Json
): Promise<Json> {
  const row = await findOne(token, path, key, values[key])
  if (!row) return call(token, 'POST', path, values)
  const rest = Object.fromEntries(Object.entries(values).filter(([k]) => k !== key))
  return call(token, 'PATCH', `${path}/${String(row.id)}`, { version: row.version, ...rest })
}
