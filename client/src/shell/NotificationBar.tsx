import { Anchor, CloseButton, Group, Text, UnstyledButton } from '@mantine/core'
import { useText } from '../platform/useText'
import classes from './NotificationBar.module.css'

/** One notice: a message from the server, about a field or the whole record. */
export interface Notice {
  /** Stable while the notice stands: its field and code. */
  key: string
  kind: 'error' | 'warning'
  message: string
  /** The field it is about ("name", "lines[1].unitPrice"), to go to it. */
  field?: string
  /** A warning the user may choose not to see again (by its code). */
  hideable?: boolean
  code?: string
}

/**
 * The notifications bar (Business Central): non-blocking notices at the top of a
 * record, errors first. A notice about a field leads to it; any can be dismissed
 * for now; a warning can be hidden for good. Flat and square, a colored edge
 * for its kind.
 */
export function NotificationBar({
  notices,
  onGoTo,
  onDismiss,
  onHide
}: {
  notices: Notice[]
  onGoTo: (field: string) => void
  onDismiss: (key: string) => void
  onHide: (notice: Notice) => void
}): React.JSX.Element | null {
  const t = useText()
  if (notices.length === 0) return null
  const sorted = [...notices].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'error' ? -1 : 1))
  return (
    <div className={classes.bar} role="status">
      {sorted.map((n) => (
        <Group key={n.key} className={classes.notice} data-kind={n.kind} gap="xs" wrap="nowrap">
          {n.field ? (
            <UnstyledButton
              className={classes.message}
              title={t('goToField')}
              onClick={() => onGoTo(n.field!)}
            >
              {n.message}
            </UnstyledButton>
          ) : (
            <Text size="sm" className={classes.message}>
              {n.message}
            </Text>
          )}
          {n.hideable && (
            <Anchor size="xs" component="button" onClick={() => onHide(n)} c="dimmed">
              {t('dontShowAgain')}
            </Anchor>
          )}
          <CloseButton
            size="sm"
            aria-label={t('dismiss')}
            title={t('dismiss')}
            onClick={() => onDismiss(n.key)}
          />
        </Group>
      ))}
    </div>
  )
}
