import { Anchor, Stack, Text, UnstyledButton } from '@mantine/core'
import { useRouter } from '@tanstack/react-router'
import { useOpenCustomizeMenu, usePersonalMenu } from '../platform/menu'
import { useRecentPages } from '../platform/recent'
import { useSessionInfo } from '../platform/session'
import { useText } from '../platform/useText'
import { Page } from '../shell/Page'
import classes from './HomePage.module.css'

/** The start page: the user's favourite pages, the pages opened last, and a way to arrange the menu. */
export function HomePage(): React.JSX.Element {
  const t = useText()
  const info = useSessionInfo()
  const menu = usePersonalMenu()
  const customize = useOpenCustomizeMenu()
  const { recent } = useRecentPages()
  const router = useRouter()
  return (
    <Page title={t('welcome', { name: info.user.name })}>
      <Stack gap="xs" maw={640}>
        <Text className={classes.sectionTitle}>{t('favourites')}</Text>
        {menu.favourites.length === 0 ? (
          <Text c="dimmed" size="sm">
            {t('noFavourites')}
          </Text>
        ) : (
          <div className={classes.favourites}>
            {menu.favourites.map((p) => (
              <UnstyledButton key={p.id} className={classes.favourite} onClick={p.go}>
                <Text size="sm" fw={600} truncate>
                  {p.label}
                </Text>
                <Text size="xs" c="dimmed" truncate>
                  {p.module}
                </Text>
              </UnstyledButton>
            ))}
          </div>
        )}
        <Anchor size="sm" component="button" onClick={customize} w="fit-content">
          {t('customizeMenu')}
        </Anchor>

        {recent.length > 0 && (
          <>
            <Text className={classes.sectionTitle} mt="md">
              {t('recent')}
            </Text>
            <Stack gap={2}>
              {recent.slice(0, 10).map((r) => (
                <Anchor
                  key={r.path}
                  size="sm"
                  component="button"
                  w="fit-content"
                  onClick={() => router.history.push(r.path)}
                >
                  {r.label}
                </Anchor>
              ))}
            </Stack>
          </>
        )}
      </Stack>
    </Page>
  )
}
