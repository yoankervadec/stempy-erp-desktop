import { CommandLayer } from './CommandBar'
import { Button, Group, Modal, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { useText } from '../platform/useText'
import { useIsTopModal } from '../platform/modalStack'

const CONFIRM_Z_INDEX = 250

/** A yes / no question. The wording comes from the caller (the server's, for actions). */
export function ConfirmDialog({
  opened,
  title,
  children,
  confirmLabel,
  danger,
  loading,
  onConfirm,
  onCancel,
  zIndex
}: {
  opened: boolean
  title: string
  children?: ReactNode
  confirmLabel?: string
  danger?: boolean
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
  /** Defaults to just above the modals (200); higher for a question asked from outside them. */
  zIndex?: number
}): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal(opened)
  return (
    <Modal
      opened={opened}
      onClose={onCancel}
      title={title}
      centered
      size="sm"
      closeOnEscape={top}
      // Above the modal it is asked from, whatever the mount order: Mantine appends a
      // modal's portal when the component mounts, so a record modal remounted after
      // loading (RecordView swaps its frame) would otherwise cover this at the same 200.
      // Below popovers (300).
      zIndex={zIndex ?? CONFIRM_Z_INDEX}
    >
      {/* No page shortcut may act under this question. */}
      {opened && <CommandLayer actions={[]} level="modal" />}
      {typeof children === 'string' ? <Text size="sm">{children}</Text> : children}
      <Group justify="flex-end" mt="lg">
        <Button variant="default" onClick={onCancel} disabled={loading}>
          {t('cancel')}
        </Button>
        <Button
          color={danger ? 'red' : undefined}
          onClick={onConfirm}
          loading={loading}
          data-autofocus
        >
          {confirmLabel ?? t('confirm')}
        </Button>
      </Group>
    </Modal>
  )
}
