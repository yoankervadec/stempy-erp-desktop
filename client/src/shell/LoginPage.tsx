import {
  Anchor,
  Button,
  Checkbox,
  Group,
  Paper,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title
} from '@mantine/core'
import { useEffect, useState } from 'react'
import type { ApiError } from '../api/client'
import { serverLabel, useSession } from '../platform/session'
import { useText } from '../platform/useText'
import { ErrorAlert } from './ErrorAlert'
import { Splash } from './Splash'

export function LoginPage(): React.JSX.Element {
  const t = useText()
  const { login, state, changeServer } = useSession()
  const server = state.status === 'signedOut' ? state.server : null
  const [userNo, setUserNo] = useState('')
  const [password, setPassword] = useState('')
  // Off by default; not offered where the token could not be kept encrypted.
  const [staySignedIn, setStaySignedIn] = useState(false)
  const [canStay, setCanStay] = useState(false)
  useEffect(() => {
    let alive = true
    void window.stempy.session
      .canStaySignedIn()
      .catch(() => false)
      .then((can) => alive && setCanStay(can))
    return () => {
      alive = false
    }
  }, [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const failure = await login(userNo.trim(), password, canStay && staySignedIn)
      if (failure) {
        setError(failure)
        setPassword('')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Splash>
      <Paper withBorder shadow="sm" p="xl" w={380}>
        <form onSubmit={submit}>
          <Stack>
            <Title order={2}>{t('appName')}</Title>
            {/* The server's message, in the language it chose from the OS's. */}
            {error && <ErrorAlert error={error} />}
            <TextInput
              label={t('userNo')}
              value={userNo}
              onChange={(e) => setUserNo(e.currentTarget.value)}
              autoFocus
              autoComplete="username"
              required
            />
            <PasswordInput
              label={t('password')}
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
              autoComplete="current-password"
              required
            />
            {canStay && (
              <Checkbox
                label={t('staySignedIn')}
                checked={staySignedIn}
                onChange={(e) => setStaySignedIn(e.currentTarget.checked)}
              />
            )}
            <Button type="submit" loading={busy} disabled={!userNo.trim() || !password}>
              {t('signIn')}
            </Button>
            {server && (
              <Group justify="space-between" gap="xs" wrap="nowrap">
                <Text size="xs" c="dimmed" truncate title={server.url}>
                  {t('server')} : {serverLabel(server)}
                </Text>
                <Anchor size="xs" component="button" type="button" onClick={changeServer}>
                  {t('changeServer')}
                </Anchor>
              </Group>
            )}
          </Stack>
        </form>
      </Paper>
    </Splash>
  )
}
