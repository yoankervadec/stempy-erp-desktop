import { Button, Group, Modal, SegmentedControl, Stack, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { useState } from 'react'
import type { DownloadTarget } from '../../../src/shared/bridge'
import { download } from '../api/download'
import type { Id, Language, MetaResource } from '../api/types'
import { useLanguage } from '../platform/meta'
import { useIsTopModal } from '../platform/modalStack'
import { useText } from '../platform/useText'
import { CommandLayer } from '../shell/CommandBar'
import { ErrorAlert } from '../shell/ErrorAlert'

/**
 * Prints a record whose resource says it can (can.print): GET {path}/{id}/pdf,
 * in the language chosen here (the user's, or the other one for a customer who
 * reads it), shown in a preview window (print, save) or saved as a file. The
 * server lays it out, marks a draft or a cancelled one, and names the file.
 */
export function PrintDialog({
  resource,
  id,
  title,
  onClose
}: {
  resource: MetaResource
  id: Id
  /** The record's name, under the dialog's title ("Invoice INV-000123"). */
  title: string
  onClose: () => void
}): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const [language, setLanguage] = useState<Language>(useLanguage())
  const [busy, setBusy] = useState<DownloadTarget | null>(null)
  const [error, setError] = useState<unknown>(null)

  const run = async (target: DownloadTarget): Promise<void> => {
    setBusy(target)
    setError(null)
    try {
      const result = await download(
        { method: 'GET', path: `${resource.path}/${id}/pdf`, query: { language } },
        target
      )
      if (result.outcome === 'canceled') return
      if (result.outcome === 'saved') {
        notifications.show({
          color: 'green',
          message: t('fileSaved', { name: result.fileName ?? '' })
        })
      }
      onClose()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal opened onClose={onClose} title={t('print')} centered size="sm" closeOnEscape={top}>
      {/* No page shortcut may act under this dialog. */}
      <CommandLayer actions={[]} level="modal" />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run('preview')
        }}
      >
        <Stack>
          <Text size="sm">{title}</Text>
          <Stack gap={4}>
            <Text size="xs" fw={500}>
              {t('printLanguage')}
            </Text>
            <SegmentedControl
              aria-label={t('printLanguage')}
              value={language}
              onChange={(v) => setLanguage(v as Language)}
              data={[
                { value: 'fr', label: t('languageFr') },
                { value: 'en', label: t('languageEn') }
              ]}
            />
          </Stack>
          {error != null && <ErrorAlert error={error} />}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={busy !== null}>
              {t('cancel')}
            </Button>
            <Button
              variant="default"
              onClick={() => void run('save')}
              loading={busy === 'save'}
              disabled={busy === 'preview'}
            >
              {t('saveAsPdf')}
            </Button>
            <Button
              type="submit"
              loading={busy === 'preview'}
              disabled={busy === 'save'}
              data-autofocus
            >
              {t('preview')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
