import { Button, Divider, Paper, Stack, Text, Title } from '@mantine/core'
import { useSession, useSessionInfo } from '../platform/session'
import { useText } from '../platform/useText'
import { Splash } from './Splash'

/**
 * Several companies and no default: every request needs X-Company-Id, so one is
 * chosen first. The SYSTEM company is not a working company: it comes last,
 * apart, as "Administration" (CLIENT_UPDATES 2026-12-10).
 */
export function CompanyPicker(): React.JSX.Element {
  const t = useText()
  const { setCompany, logout } = useSession()
  const info = useSessionInfo()
  const working = info.companies.filter((c) => !c.isSystem)
  const system = info.companies.find((c) => c.isSystem)
  return (
    <Splash>
      <Paper withBorder shadow="sm" p="xl" w={380}>
        <Stack>
          <Title order={3}>{t('chooseCompany')}</Title>
          {working.map((c) => (
            <Button
              key={c.id}
              variant="default"
              justify="space-between"
              onClick={() => setCompany(c.id)}
            >
              <Text fw={600}>{c.code}</Text>
              {c.description && (
                <Text size="sm" c="dimmed" ml="sm">
                  {c.description}
                </Text>
              )}
            </Button>
          ))}
          {system && (
            <>
              {working.length > 0 && <Divider />}
              <Button variant="default" onClick={() => setCompany(system.id)}>
                {t('administration')}
              </Button>
            </>
          )}
          <Button variant="subtle" onClick={() => logout()}>
            {t('signOut')}
          </Button>
        </Stack>
      </Paper>
    </Splash>
  )
}
