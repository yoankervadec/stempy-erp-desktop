import { Button, Group, Modal, Select, Stack, Text } from '@mantine/core'
import { useMemo, useState } from 'react'
import { ApiError } from '../api/client'
import { useMe } from '../platform/me'
import { useIsTopModal } from '../platform/modalStack'
import { useSession, useSessionInfo } from '../platform/session'
import { timeZones } from '../platform/timeZone'
import { useText } from '../platform/useText'
import { CommandLayer } from './CommandBar'
import { ErrorAlert } from './ErrorAlert'

/** The "follow the company" choice in the picker (no IANA id has a colon). */
const COMPANY = ':company'

/**
 * The user's own time zone: PATCH /auth/me { timeZone }, an IANA region, or
 * null to follow the company's. Kept for every company; the server checks it
 * (422 UNKNOWN_TIME_ZONE). Like the language, it is the session's: every window
 * reads everything again.
 */
export function TimeZoneDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const info = useSessionInfo()
  const me = useMe()
  const { setTimeZone } = useSession()
  const [value, setValue] = useState<string>(info.user.timeZone ?? COMPANY)
  const [fieldError, setFieldError] = useState<string | undefined>()
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const data = useMemo(() => {
    const zones = timeZones()
    // A zone this Chromium does not list stays choosable.
    if (info.user.timeZone && !zones.includes(info.user.timeZone)) zones.push(info.user.timeZone)
    return [
      { value: COMPANY, label: t('timeZoneCompanyDefault') },
      ...zones.map((z) => ({ value: z, label: z }))
    ]
  }, [info.user.timeZone, t])

  async function submit(): Promise<void> {
    const choice = value === COMPANY ? null : value
    if (choice === info.user.timeZone) {
      onClose()
      return
    }
    setBusy(true)
    setError(null)
    setFieldError(undefined)
    try {
      // On success the session is read again and this dialog goes with the screens.
      await setTimeZone(choice)
      onClose()
    } catch (e) {
      const mine =
        e instanceof ApiError ? e.problem.errors?.find((x) => x.field === 'timeZone') : undefined
      if (mine) setFieldError(mine.message)
      else setError(e)
      setBusy(false)
    }
  }

  return (
    <Modal opened onClose={onClose} title={t('timeZone')} centered size="sm" closeOnEscape={top}>
      <CommandLayer actions={[]} level="modal" />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <Stack>
          <Select
            label={t('timeZone')}
            placeholder={t('timeZonePick')}
            data={data}
            value={value}
            onChange={(v) => v && setValue(v)}
            searchable
            allowDeselect={false}
            error={fieldError}
            limit={50}
          />
          <Text size="xs" c="dimmed">
            {t('timeZoneHint', { zone: me.timeZone })}
          </Text>
          {error != null && <ErrorAlert error={error} />}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={busy}>
              {t('cancel')}
            </Button>
            {/* Not the picker: it would open its list at once. */}
            <Button type="submit" loading={busy} data-autofocus>
              {t('ok')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
