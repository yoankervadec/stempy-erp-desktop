import { Button, Group, Paper, Stack, Text, Title } from '@mantine/core'
import { useEffect } from 'react'
import { SUPPORTED_API_VERSION } from '../api/types'
import { useSession } from '../platform/session'
import { useUpdateState } from '../platform/updates'
import { useText } from '../platform/useText'
import { Splash } from './Splash'

/** The server speaks a newer API than this build: nothing else is shown. */
export function UpdateRequired({ serverVersion }: { serverVersion: number }): React.JSX.Element {
  const t = useText()
  const { logout } = useSession()
  const update = useUpdateState()
  // The update this needs may be out already: look now rather than at the next check.
  useEffect(() => {
    void window.stempy.updates.check().catch(() => {})
  }, [])
  return (
    <Splash>
      <Paper withBorder p="xl" maw={480}>
        <Stack>
          <Title order={3}>{t('updateRequiredTitle')}</Title>
          <Text>
            {t('updateRequiredBody', { server: serverVersion, client: SUPPORTED_API_VERSION })}
          </Text>
          {update.status === 'downloading' && (
            <Text size="sm" c="dimmed">
              {t('updateDownloading', { version: update.version })}
            </Text>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => logout()}>
              {t('signOut')}
            </Button>
            {update.status === 'ready' && (
              <Button onClick={() => void window.stempy.updates.install()}>
                {t('restartToUpdate')}
              </Button>
            )}
          </Group>
        </Stack>
      </Paper>
    </Splash>
  )
}
