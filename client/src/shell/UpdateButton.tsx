import { Button } from '@mantine/core'
import { useUpdateState } from '../platform/updates'
import { useText } from '../platform/useText'
import classes from './AppLayout.module.css'

/**
 * In the title bar once an update is downloaded: restarts into it. Otherwise
 * nothing (the download is quiet, and an update left there installs on the next
 * quit anyway).
 */
export function UpdateButton(): React.JSX.Element | null {
  const t = useText()
  const update = useUpdateState()
  if (update.status !== 'ready') return null
  return (
    <Button
      size="compact-sm"
      className={classes.updateButton}
      title={t('updateReadyHint', { version: update.version })}
      onClick={() => void window.stempy.updates.install()}
    >
      {t('restartToUpdate')}
    </Button>
  )
}
