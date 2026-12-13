import { notifications } from '@mantine/notifications'
import { ApiError } from '../api/client'

/** A failed call from the shell's menus, as a notification: its title, detail and request id. */
export function showError(error: unknown, requestIdLabel: string): void {
  const p = error instanceof ApiError ? error.problem : null
  notifications.show({
    color: 'red',
    title: p?.title ?? String(error),
    message: [p?.detail, p?.requestId && `${requestIdLabel}: ${p.requestId}`]
      .filter(Boolean)
      .join(' - ')
  })
}
