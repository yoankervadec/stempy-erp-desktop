import { notifications } from '@mantine/notifications'
import { useState } from 'react'
import type { ApiRequest, DownloadTarget } from '../../../src/shared/bridge'
import { download } from '../api/download'
import type { PageAction } from '../shell/Page'
import { useText } from './useText'

/** The export formats a screen may offer (the server's names). */
export type ExportFormat = 'xlsx' | 'csv'

const FORMATS: ExportFormat[] = ['xlsx', 'csv']

/**
 * What to ask the server for one format: the export request, or null when the
 * screen already knows there is nothing to export (a filter matching nothing).
 */
export type ExportRequest = (format: ExportFormat) => Promise<ApiRequest | null>

export interface ExportControl {
  /** The "Open in Excel" and "Export" actions, for a page's action bar. */
  actions: PageAction[]
  /** The last export's failure, for an ErrorAlert, until closed or another export. */
  error: unknown
  retry: () => void
  clear: () => void
}

/**
 * Exports of one screen (a list, a report): the server makes the file, the main
 * process saves it (Save dialog) or opens it (Excel). One at a time.
 *
 * `offered`: the formats the screen may export, in the server's names; others
 * (pdf, until printing is built) are left out.
 */
export function useExport(
  offered: readonly string[],
  request: ExportRequest,
  disabled = false
): ExportControl {
  const t = useText()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [last, setLast] = useState<{ format: ExportFormat; target: DownloadTarget } | null>(null)

  const run = async (format: ExportFormat, target: DownloadTarget): Promise<void> => {
    if (busy) return
    setBusy(true)
    setError(null)
    setLast({ format, target })
    try {
      const req = await request(format)
      if (!req) {
        notifications.show({ message: t('exportNothing') })
        return
      }
      const result = await download(req, target)
      const name = result.fileName ?? ''
      if (result.outcome === 'saved') {
        notifications.show({ color: 'green', message: t('fileSaved', { name }) })
      } else if (result.openError) {
        notifications.show({
          color: 'red',
          message: t('fileNotOpened', { name, reason: result.openError })
        })
      }
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const formats = FORMATS.filter((f) => offered.includes(f))
  const actions: PageAction[] =
    formats.length === 0
      ? []
      : [
          ...(formats.includes('xlsx')
            ? [
                {
                  key: 'openInExcel',
                  label: t('openInExcel'),
                  disabled,
                  loading: busy,
                  onClick: () => void run('xlsx', 'open')
                }
              ]
            : []),
          {
            key: 'export',
            label: t('export'),
            disabled: disabled || busy,
            onClick: () => {},
            items: formats.map((f) => ({
              key: f,
              label: t(`export.${f}`),
              onClick: () => void run(f, 'save')
            }))
          }
        ]

  return {
    actions,
    error,
    retry: () => {
      if (last) void run(last.format, last.target)
    },
    clear: () => setError(null)
  }
}
