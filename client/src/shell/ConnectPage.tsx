import { Alert, Button, Group, Paper, Stack, Text, TextInput, Title } from '@mantine/core'
import { useState } from 'react'
import {
  MAX_SERVER_INPUT,
  type ConnectFailure,
  type ConnectResult,
  type ServerInfo
} from '../../../src/shared/bridge'
import type { TextKey } from '../platform/i18n'
import { serverLabel, useSession } from '../platform/session'
import { useText } from '../platform/useText'
import { Splash } from './Splash'

const FAILURE_TEXT: Record<ConnectFailure, TextKey> = {
  invalid: 'connectInvalid',
  insecure: 'connectInsecure',
  unknownCode: 'connectUnknownCode',
  unreachable: 'connectUnreachable',
  notStempy: 'connectNotStempy'
}

/**
 * The first screen of a new installation: which server this app talks to. The
 * user types their company's code (each customer has a server of its own) or a
 * server's address; the main process resolves it and checks a Stempy server
 * answers there. Also reached from the sign-in form to change server.
 */
export function ConnectPage({ previous }: { previous: ServerInfo | null }): React.JSX.Element {
  const t = useText()
  const { connect, cancelChangeServer } = useSession()
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Extract<ConnectResult, { server: null }> | null>(null)

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    setBusy(true)
    setFailure(null)
    try {
      const result = await connect(input.trim())
      if (!result.server) setFailure(result)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Splash>
      <Paper withBorder shadow="sm" p="xl" w={420}>
        <form onSubmit={submit}>
          <Stack>
            <Title order={2}>{t('appName')}</Title>
            <Text size="sm">{t('connectIntro')}</Text>
            {failure && (
              <Alert color="red" title={t(FAILURE_TEXT[failure.failure], { input: input.trim() })}>
                {failure.url && (
                  <Text size="xs" c="dimmed" style={{ userSelect: 'text' }}>
                    {failure.url}
                  </Text>
                )}
              </Alert>
            )}
            <TextInput
              label={t('serverInput')}
              description={t('serverInputHint')}
              placeholder="company-a"
              value={input}
              onChange={(e) => setInput(e.currentTarget.value)}
              maxLength={MAX_SERVER_INPUT}
              autoFocus
              required
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
            />
            <Group justify="space-between">
              {previous ? (
                <Button variant="subtle" onClick={cancelChangeServer}>
                  {t('back')}
                </Button>
              ) : (
                <span />
              )}
              <Button type="submit" loading={busy} disabled={!input.trim()}>
                {t('connect')}
              </Button>
            </Group>
            {previous && (
              <Text size="xs" c="dimmed">
                {t('currentServer', { server: serverLabel(previous) })}
              </Text>
            )}
          </Stack>
        </form>
      </Paper>
    </Splash>
  )
}
