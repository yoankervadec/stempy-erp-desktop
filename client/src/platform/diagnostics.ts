import { notifications } from '@mantine/notifications'
import { useContext, useEffect } from 'react'
import { ApiError } from '../api/client'
import { useDisplay } from './display'
import { MetaContext } from './meta'
import { useSession } from './session'

/**
 * Tells the main process what this window is showing, for "Copy Diagnostics":
 * the API version, the company and language, the display settings. (The page
 * it reads itself, from the window's URL.)
 */
export function useDiagnosticsContext(): void {
  const meta = useContext(MetaContext)
  const { state } = useSession()
  const { zoom, density } = useDisplay()
  const info = state.status === 'signedIn' ? state.info : null
  const company = info?.companies.find((c) => c.id === info.companyId)?.code ?? null
  const apiVersion = meta?.apiVersion ?? null
  const language = meta?.language ?? null
  useEffect(() => {
    window.stempy.diagnostics.setContext({ apiVersion, language, company, zoom, density })
    return () => window.stempy.diagnostics.setContext(null)
  }, [apiVersion, language, company, zoom, density])
}

/**
 * Whether an error is one to send to support: the server unreachable or failing,
 * something refused that should not have been, an error in the app itself. Not
 * what the user corrects (a wrong password, a refused value, a conflict).
 */
export function worthReporting(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true
  return ![400, 401, 409, 422].includes(error.status)
}

/** An error shown on screen, as the note that heads the diagnostics. */
export function errorNote(error: unknown): string {
  if (error instanceof ApiError) {
    const p = error.problem
    return [
      `${p.title} (${p.status} ${p.code})`,
      p.detail,
      ...(p.errors ?? []).map((e) => `${e.field}: ${e.code} ${e.message}`),
      p.requestId && `Request id: ${p.requestId}`
    ]
      .filter(Boolean)
      .join('\n')
  }
  if (error instanceof Error) return error.stack || `${error.name}: ${error.message}`
  return String(error)
}

/**
 * Logs a render error (React's onCaughtError / onUncaughtError): console.error
 * reaches the main process log (src/main/diagnostics.ts, watchWindow). The
 * component stack says where; the last lines go into "Copy Diagnostics".
 */
export function logRenderError(
  caught: boolean,
  error: unknown,
  info: { componentStack?: string | null }
): void {
  const what = caught ? 'Render error (caught by a boundary)' : 'Render error (not caught)'
  const where = (info.componentStack ?? '').trim().split('\n').slice(0, 12).join('\n')
  console.error(`${what}: ${errorNote(error)}${where ? `\nComponents:\n${where}` : ''}`)
}

/** Copies the diagnostics, an error first when there is one, and says so. */
export async function copyDiagnostics(copiedMessage: string, error?: unknown): Promise<void> {
  await window.stempy.diagnostics.copy(error === undefined ? undefined : errorNote(error))
  notifications.show({ message: copiedMessage })
}
