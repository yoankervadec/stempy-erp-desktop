import { Button, Group, Modal, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { ApiError } from '../api/client'
import { DateField } from '../fields/DateField'
import { formatDate } from '../platform/format'
import { useMe, useSetWorkDate } from '../platform/me'
import { useLanguage } from '../platform/meta'
import { useIsTopModal } from '../platform/modalStack'
import { useText } from '../platform/useText'
import { CommandLayer } from './CommandBar'
import { ErrorAlert } from './ErrorAlert'

/**
 * The session's work date (NAV's): PATCH /auth/me { workDate }, or null to go
 * back to today. The server decides what it changes (new documents, posting
 * dialogs) and refuses a bad date on the field.
 */
export function WorkDateDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const t = useText()
  const language = useLanguage()
  const top = useIsTopModal()
  const me = useMe()
  const setWorkDate = useSetWorkDate()
  const [value, setValue] = useState(me.workDate ?? me.today)
  const [fieldError, setFieldError] = useState<string | undefined>()
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function save(workDate: string | null): Promise<void> {
    setBusy(true)
    setError(null)
    setFieldError(undefined)
    try {
      await setWorkDate(workDate)
      onClose()
    } catch (e) {
      const mine =
        e instanceof ApiError ? e.problem.errors?.find((x) => x.field === 'workDate') : undefined
      if (mine) setFieldError(mine.message)
      else setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal opened onClose={onClose} title={t('workDate')} centered size="sm" closeOnEscape={top}>
      <CommandLayer actions={[]} level="modal" />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          // Today itself is no work date: the session follows the calendar again.
          void save(value === '' || value === me.today ? null : value)
        }}
      >
        <Stack>
          <DateField
            label={t('workDate')}
            // `t` here is back to the calendar's today.
            today={me.today}
            value={value}
            error={fieldError}
            required
            onChange={setValue}
            data-autofocus
          />
          <Text size="xs" c="dimmed">
            {t('workDateHint', { today: formatDate(me.today, language) })}
          </Text>
          {error != null && <ErrorAlert error={error} />}
          <Group justify="space-between">
            <Button
              variant="default"
              onClick={() => void save(null)}
              disabled={busy || me.workDate === null}
            >
              {t('useToday')}
            </Button>
            <Group gap="xs">
              <Button variant="default" onClick={onClose} disabled={busy}>
                {t('cancel')}
              </Button>
              <Button type="submit" loading={busy} disabled={value === ''}>
                {t('ok')}
              </Button>
            </Group>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
