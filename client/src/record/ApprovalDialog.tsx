import { Alert, Button, Group, Modal, PasswordInput, Stack, Text, TextInput } from '@mantine/core'
import { useState } from 'react'
import { ApiError } from '../api/client'
import type { FieldError, MetaResource } from '../api/types'
import { locale } from '../platform/i18n'
import { useLanguage } from '../platform/meta'
import { useIsTopModal } from '../platform/modalStack'
import { useText } from '../platform/useText'
import { CommandLayer } from '../shell/CommandBar'
import { ErrorAlert } from '../shell/ErrorAlert'
import { askPlace, type Approval } from './approval'

/** "15" (a percentage as the server sends it) as "15 %" in the user's language. */
function percent(value: unknown, language: 'fr' | 'en'): string | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (Number.isNaN(n)) return String(value)
  return new Intl.NumberFormat(locale(language), {
    style: 'percent',
    maximumFractionDigits: 2
  }).format(n / 100)
}

/**
 * A supervisor's approval for a save above the user's limit (APPROVAL_REQUIRED):
 * what asks too much, with the server's message, the value and the limit from
 * its params; then a user number and PIN. `onApprove` sends the same save with
 * them; a refusal of the approval (wrong PIN, the approver's limit, too many
 * tries) stays here. The PIN is cleared after every try, never kept.
 */
export function ApprovalDialog({
  resource,
  asks,
  onApprove,
  onCancel
}: {
  resource: MetaResource
  asks: FieldError[]
  /** Resolves once the save is done or refused for another reason; throws an approval refusal. */
  onApprove: (approval: Approval) => Promise<void>
  onCancel: () => void
}): React.JSX.Element {
  const t = useText()
  const language = useLanguage()
  const top = useIsTopModal()
  const [userNo, setUserNo] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<unknown>(null)

  async function submit(): Promise<void> {
    setBusy(true)
    setRefusal(null)
    try {
      await onApprove({ userNo: userNo.trim(), pin })
    } catch (e) {
      setRefusal(e)
    } finally {
      setPin('')
      setBusy(false)
    }
  }

  const approvalErrors =
    refusal instanceof ApiError
      ? (refusal.problem.errors ?? []).filter((x) => x.field === 'approval')
      : []

  return (
    <Modal
      opened
      onClose={onCancel}
      title={t('approvalTitle')}
      centered
      size="md"
      closeOnEscape={top}
    >
      <CommandLayer actions={[]} level="modal" />
      <form
        data-approval
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <Stack>
          <Stack gap={4}>
            {asks.map((ask) => {
              const place = askPlace(resource, ask.field)
              const value = percent(ask.params?.value, language)
              const limit = percent(ask.params?.limit, language)
              return (
                <div key={ask.field} data-ask={ask.field}>
                  <Text size="sm" fw={700}>
                    {place.line === null
                      ? place.label
                      : `${t('lineNo', { n: place.line })} - ${place.label}`}
                  </Text>
                  <Text size="sm">{ask.message}</Text>
                  {value !== null && limit !== null && (
                    <Text size="sm" c="dimmed">
                      {t('approvalLimit', { value, limit })}
                    </Text>
                  )}
                </div>
              )
            })}
          </Stack>
          <TextInput
            label={t('approverUserNo')}
            value={userNo}
            onChange={(e) => setUserNo(e.currentTarget.value)}
            autoComplete="off"
            required
            data-autofocus
          />
          <PasswordInput
            label={t('pin')}
            value={pin}
            onChange={(e) => setPin(e.currentTarget.value)}
            inputMode="numeric"
            autoComplete="off"
            required
          />
          {approvalErrors.length > 0 ? (
            <Alert color="red" p="xs">
              {approvalErrors.map((x) => (
                <Text key={x.code} size="sm">
                  {x.message}
                </Text>
              ))}
            </Alert>
          ) : (
            refusal != null && <ErrorAlert error={refusal} />
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onCancel} disabled={busy}>
              {t('cancel')}
            </Button>
            <Button type="submit" loading={busy} disabled={!userNo.trim() || !pin}>
              {t('approve')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
