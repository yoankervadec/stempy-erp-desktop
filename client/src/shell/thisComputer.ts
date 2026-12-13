import { notifications } from '@mantine/notifications'
import { ApiError, callJson } from '../api/client'
import type { Row } from '../api/types'
import { useResource } from '../platform/meta'
import { useText } from '../platform/useText'
import { useRecordStack } from '../record/recordStackContext'
import { showError } from './showError'

/**
 * "This computer": the workstation this computer is paired to in the company
 * (GET {path}/current, API_GUIDE 13h), opened in a record modal; or a word that
 * it is not paired. Null when /meta has no workstations (no right to read them,
 * the SYSTEM company): the record could not be shown.
 */
export function useOpenThisComputer(): (() => void) | null {
  const t = useText()
  const resource = useResource('workstation')
  const stack = useRecordStack()
  if (!resource || !stack) return null
  return () => {
    // The main process reads this answer too: a 404 DEVICE_NOT_PAIRED drops the key.
    callJson<Row>({ method: 'GET', path: `${resource.path}/current` }).then(
      (row) => {
        const id = row[resource.idField]
        if (typeof id === 'number') stack.open(resource.key, id)
      },
      (e: unknown) => {
        if (e instanceof ApiError && e.code === 'DEVICE_NOT_PAIRED') {
          notifications.show({ message: t('thisComputerNotPaired') })
        } else showError(e, t('requestId'))
      }
    )
  }
}
