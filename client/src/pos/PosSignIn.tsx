import { Alert, Button, Paper, PasswordInput, Stack, Text, TextInput } from '@mantine/core'
import { useState } from 'react'
import type { PosSessionInfo } from '../../../src/shared/bridge'
import { ApiError } from '../api/client'
import { useText } from '../platform/useText'
import { ErrorAlert } from '../shell/ErrorAlert'

/**
 * The POS prompt: an employee's staff ID and PIN (API_GUIDE 13i). The PIN is
 * masked and cleared after every try; it goes to the main process and the server
 * only. A refusal shows the server's message (INVALID_CREDENTIALS,
 * LOGIN_RATE_LIMITED, NOT_A_STORE_ACCOUNT, STORE_MISMATCH, DEVICE_NOT_PAIRED...).
 */
export function PosSignIn({
  ended,
  onSignedIn
}: {
  /** The server ended the session before: say why the prompt is back. */
  ended: boolean
  onSignedIn: (info: PosSessionInfo) => void
}): React.JSX.Element {
  const t = useText()
  const [employeeNo, setEmployeeNo] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const typed = pin
    setPin('')
    try {
      const result = await window.stempy.pos.signIn(employeeNo.trim(), typed)
      if (result.pos) onSignedIn(result.pos)
      else setError(new ApiError(result.response))
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Paper withBorder p="md" w={340} data-pos-prompt>
      <form onSubmit={submit}>
        <Stack gap="sm">
          <Text size="sm">{t('posPrompt')}</Text>
          {ended && !error && <Alert color="gray">{t('posEnded')}</Alert>}
          {error !== null && <ErrorAlert error={error} />}
          <TextInput
            label={t('posStaffId')}
            value={employeeNo}
            onChange={(e) => setEmployeeNo(e.currentTarget.value)}
            autoFocus
            autoComplete="off"
            required
          />
          <PasswordInput
            label={t('posPin')}
            value={pin}
            onChange={(e) => setPin(e.currentTarget.value)}
            inputMode="numeric"
            autoComplete="off"
            required
          />
          <Button type="submit" loading={busy} disabled={!employeeNo.trim() || !pin}>
            {t('signIn')}
          </Button>
        </Stack>
      </form>
    </Paper>
  )
}
