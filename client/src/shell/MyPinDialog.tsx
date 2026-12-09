import { Button, Group, Modal, PasswordInput, Stack, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { useState } from 'react'
import { setOwnPin } from '../api/access'
import { ApiError } from '../api/client'
import { useIsTopModal } from '../platform/modalStack'
import { useText } from '../platform/useText'
import { CommandLayer } from './CommandBar'
import { ErrorAlert } from './ErrorAlert'

type Field = 'currentPassword' | 'pin'
const FIELDS: readonly string[] = ['currentPassword', 'pin'] satisfies Field[]

/**
 * PUT /auth/me/pin: set or remove the user's own PIN, with their current
 * password. The server checks the PIN's form (INVALID_FORMAT) and the password;
 * field errors land on the inputs. The second PIN box only catches a typo.
 * Nothing is kept once the dialog closes.
 */
export function MyPinDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const [current, setCurrent] = useState('')
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({})
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const mismatch = again !== '' && again !== pin

  async function submit(value: string | null): Promise<void> {
    setBusy(true)
    setError(null)
    setFieldErrors({})
    try {
      await setOwnPin({ currentPassword: current, pin: value })
      notifications.show({ color: 'green', message: t(value === null ? 'pinRemoved' : 'pinSaved') })
      onClose()
    } catch (e) {
      const errors = e instanceof ApiError ? (e.problem.errors ?? []) : []
      const mine = errors.filter((x) => FIELDS.includes(x.field))
      setFieldErrors(Object.fromEntries(mine.map((x) => [x.field, x.message])))
      if (mine.length < errors.length || errors.length === 0) setError(e)
      if (mine.some((x) => x.field === 'currentPassword')) setCurrent('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal opened onClose={onClose} title={t('myPin')} centered size="sm" closeOnEscape={top}>
      <CommandLayer actions={[]} level="modal" />
      <form
        data-my-pin
        onSubmit={(e) => {
          e.preventDefault()
          if (!mismatch) void submit(pin)
        }}
      >
        <Stack>
          <Text size="sm" c="dimmed">
            {t('myPinHint')}
          </Text>
          <PasswordInput
            label={t('currentPassword')}
            value={current}
            onChange={(e) => setCurrent(e.currentTarget.value)}
            error={fieldErrors.currentPassword}
            autoComplete="current-password"
            required
            data-autofocus
          />
          <PasswordInput
            label={t('newPin')}
            value={pin}
            onChange={(e) => setPin(e.currentTarget.value)}
            error={fieldErrors.pin}
            inputMode="numeric"
            autoComplete="off"
          />
          <PasswordInput
            label={t('confirmNewPin')}
            value={again}
            onChange={(e) => setAgain(e.currentTarget.value)}
            error={mismatch ? t('pinsDiffer') : undefined}
            inputMode="numeric"
            autoComplete="off"
          />
          {error != null && <ErrorAlert error={error} />}
          <Group justify="space-between">
            <Button
              variant="default"
              color="red"
              onClick={() => void submit(null)}
              disabled={busy || !current}
            >
              {t('removePin')}
            </Button>
            <Group gap="xs">
              <Button variant="default" onClick={onClose} disabled={busy}>
                {t('cancel')}
              </Button>
              <Button type="submit" loading={busy} disabled={!current || !pin || again !== pin}>
                {t('setPin')}
              </Button>
            </Group>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
