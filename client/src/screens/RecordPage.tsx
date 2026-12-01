import { Alert } from '@mantine/core'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useResource } from '../platform/meta'
import { useText } from '../platform/useText'
import { useRecordStack } from '../record/recordStackContext'
import { ResourceList } from './ResourcePage'

/**
 * A record's own route (a link, "new" from elsewhere): its list, with the record
 * open in a modal over it, as every record opens. Closing the modal goes back to
 * the list's route.
 */
export function RecordPage(): React.JSX.Element {
  const t = useText()
  const navigate = useNavigate()
  const stack = useRecordStack()
  const { resourceKey, recordId } = useParams({ from: '/r/$resourceKey/$recordId' })
  const resource = useResource(resourceKey)
  const id = recordId === 'new' ? null : /^\d+$/.test(recordId) ? Number(recordId) : undefined
  const valid = !!resource && id !== undefined && (id !== null || resource.can.create)

  useEffect(() => {
    if (!valid || !stack) return
    const key = stack.open(resourceKey, id, {
      onClose: () => void navigate({ to: '/r/$resourceKey', params: { resourceKey } })
    })
    // Leaving the route another way (a link, the menu) takes the modal along.
    return () => stack.remove(key)
  }, [valid, stack, resourceKey, id, navigate])

  if (!valid) return <Alert color="gray">{t('notInMeta')}</Alert>
  return <ResourceList resourceKey={resourceKey} />
}
