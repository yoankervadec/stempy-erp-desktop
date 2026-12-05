import { Alert, Button, Group, Modal, SegmentedControl, Stack, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { useState } from 'react'
import type { DownloadTarget } from '../../../src/shared/bridge'
import { parseSkippedIds } from '../api/bulk'
import { download } from '../api/download'
import type { Id, Language, MetaResource } from '../api/types'
import { useLanguage } from '../platform/meta'
import { useIsTopModal } from '../platform/modalStack'
import { useText } from '../platform/useText'
import { CommandLayer } from '../shell/CommandBar'
import { ErrorAlert } from '../shell/ErrorAlert'

/** Selected rows printed as one PDF: POST {printBulk.path} { ids, language }. */
export interface BulkPrint {
  path: string
  max: number
  ids: Id[]
  /** How a row is named when it was not printed. */
  titleOf: (id: Id) => string
  /** Some rows were not printed (deleted since the list loaded): the list reads its rows again. */
  onSkipped: () => void
}

/** About a third of a second per document (CLIENT_UPDATES 2026-12-05). */
const SECONDS_PER_DOCUMENT = 0.35

/**
 * Prints a record whose resource says it can (can.print): GET {path}/{id}/pdf,
 * or rows selected in a list as one PDF (printBulk), in the language chosen
 * here (the user's, or the other one for a customer who reads it), shown in a
 * preview window (print, save) or saved as a file. The server lays it out, marks
 * a draft or a cancelled one, and names the file.
 */
export function PrintDialog({
  resource,
  id,
  bulk,
  title,
  onClose
}: {
  resource: MetaResource
  /** One record; or `bulk`. */
  id?: Id
  bulk?: BulkPrint
  /** The record's name, under the dialog's title ("Invoice INV-000123"). */
  title?: string
  onClose: () => void
}): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const [language, setLanguage] = useState<Language>(useLanguage())
  const [busy, setBusy] = useState<DownloadTarget | null>(null)
  const [error, setError] = useState<unknown>(null)
  // More than the server takes in one PDF: the user selects fewer.
  const tooMany = !!bulk && bulk.ids.length > bulk.max

  const run = async (target: DownloadTarget): Promise<void> => {
    if (tooMany) return
    setBusy(target)
    setError(null)
    try {
      const result = await download(
        bulk
          ? { method: 'POST', path: bulk.path, body: { ids: bulk.ids, language } }
          : { method: 'GET', path: `${resource.path}/${id}/pdf`, query: { language } },
        target
      )
      const skipped = parseSkippedIds(result.response.skippedIds)
      if (bulk && skipped.length > 0) {
        notifications.show({
          color: 'yellow',
          autoClose: false,
          message: t('notPrinted', {
            rows: skipped
              .map(
                (s) => `${bulk.titleOf(s.id)} (${s.code === 'NOT_FOUND' ? t('notFound') : s.code})`
              )
              .join(', ')
          })
        })
        bulk.onSkipped()
      }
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
          <Text size="sm">{bulk ? t('printDocuments', { count: bulk.ids.length }) : title}</Text>
          {tooMany && <Alert color="yellow">{t('printTooMany', { max: bulk!.max })}</Alert>}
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
          {bulk && busy && (
            <Text size="xs" c="dimmed">
              {t('printing', {
                count: bulk.ids.length,
                seconds: Math.max(1, Math.round(bulk.ids.length * SECONDS_PER_DOCUMENT))
              })}
            </Text>
          )}
          {error != null && <ErrorAlert error={error} />}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={busy !== null}>
              {t('cancel')}
            </Button>
            <Button
              variant="default"
              onClick={() => void run('save')}
              loading={busy === 'save'}
              disabled={busy === 'preview' || tooMany}
            >
              {t('saveAsPdf')}
            </Button>
            <Button
              type="submit"
              loading={busy === 'preview'}
              disabled={busy === 'save' || tooMany}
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
