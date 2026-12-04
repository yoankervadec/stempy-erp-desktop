import { Button, Center, FileButton, Group, Image, Loader, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { UPLOAD_TYPES, type UploadType } from '../../../src/shared/bridge'
import { ApiError, call } from '../api/client'
import { fetchBytes, upload } from '../api/download'
import type { Id } from '../api/types'
import { isNewRecordMeta } from '../api/types'
import { useText } from '../platform/useText'
import { ConfirmDialog } from '../shell/ConfirmDialog'
import { ErrorAlert } from '../shell/ErrorAlert'
import type { RecordPanelProps } from './registry'

/** The server refuses a larger logo (IMAGE_TOO_LARGE); checked here first, to spare the upload. */
const MAX_LOGO_BYTES = 500 * 1024

function dataUrl(contentType: string, bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return `data:${contentType};base64,${btoa(binary)}`
}

function isUploadType(type: string): type is UploadType {
  return (UPLOAD_TYPES as readonly string[]).includes(type)
}

/**
 * A company's logo, printed at the top of its PDFs: GET / PUT / DELETE
 * {path}/{id}/logo. The image is the PUT's whole body (not JSON), its type in
 * Content-Type. The words (upload, remove, hint, none) are the tab's, from /meta.
 */
export function LogoPanel({
  resource,
  tab,
  record,
  onChanged
}: RecordPanelProps): React.JSX.Element {
  const t = useText()
  const id = record[resource.idField] as Id
  const path = `${resource.path}/${id}/logo`
  const texts = tab.texts
  const meta = record._meta && !isNewRecordMeta(record._meta) ? record._meta : null
  const canUpdate = resource.can.update && meta?.can.update !== false

  const logo = useQuery({
    queryKey: ['company-logo', resource.key, id],
    queryFn: async () => {
      try {
        const file = await fetchBytes({ method: 'GET', path })
        return { url: dataUrl(file.contentType, file.bytes), bytes: file.bytes.length }
      } catch (e) {
        if (e instanceof ApiError && e.code === 'LOGO_NOT_FOUND') return null
        throw e
      }
    },
    staleTime: 0
  })

  const [busy, setBusy] = useState(false)
  /** A refusal of the picked file: shown under the picker. */
  const [fileError, setFileError] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)

  const changed = async (): Promise<void> => {
    await logo.refetch()
    // The history has a new entry.
    onChanged()
  }

  const pick = async (file: File | null): Promise<void> => {
    if (!file) return
    setFileError(null)
    setError(null)
    // Not an image the server takes, or too large: its own hint says what it takes.
    if (!isUploadType(file.type) || file.size > MAX_LOGO_BYTES) {
      setFileError(texts.hint ?? file.name)
      return
    }
    setBusy(true)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      await upload({ method: 'PUT', path }, { contentType: file.type, bytes })
      await changed()
    } catch (e) {
      const onLogo =
        e instanceof ApiError ? (e.problem.errors ?? []).find((x) => x.field === 'logo') : undefined
      if (onLogo) setFileError(onLogo.message)
      else setError(e)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await call({ method: 'DELETE', path })
      setConfirmRemove(false)
      await changed()
    } catch (e) {
      setConfirmRemove(false)
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  if (logo.isPending) {
    return (
      <Center p="md">
        <Loader size="sm" />
      </Center>
    )
  }

  return (
    <Stack gap="sm" p="xs">
      {logo.isError && <ErrorAlert error={logo.error} onRetry={() => void logo.refetch()} />}
      {error != null && <ErrorAlert error={error} onClose={() => setError(null)} />}
      {logo.data ? (
        <Image
          src={logo.data.url}
          alt={tab.label}
          fit="contain"
          w="auto"
          maw={360}
          mah={160}
          style={{ border: '1px solid var(--mantine-color-default-border)', padding: 8 }}
        />
      ) : (
        !logo.isError && (
          <Text size="sm" c="dimmed">
            {texts.none}
          </Text>
        )
      )}
      {canUpdate && (
        <>
          <Group gap="xs">
            <FileButton accept={UPLOAD_TYPES.join(',')} onChange={(f) => void pick(f)}>
              {(props) => (
                <Button {...props} variant="default" loading={busy}>
                  {texts.upload}
                </Button>
              )}
            </FileButton>
            {logo.data && (
              <Button
                variant="subtle"
                color="red"
                disabled={busy}
                onClick={() => setConfirmRemove(true)}
              >
                {texts.remove}
              </Button>
            )}
          </Group>
          <Text size="xs" c={fileError ? 'red' : 'dimmed'}>
            {fileError ?? texts.hint}
          </Text>
        </>
      )}
      <ConfirmDialog
        opened={confirmRemove}
        title={texts.remove ?? t('confirm')}
        confirmLabel={texts.remove}
        danger
        loading={busy}
        onConfirm={() => void remove()}
        onCancel={() => setConfirmRemove(false)}
      />
    </Stack>
  )
}
