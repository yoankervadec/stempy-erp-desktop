import { Anchor, Stack, Text, UnstyledButton } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchHome } from '../api/home'
import { useRouter } from '@tanstack/react-router'
import { useOpenCustomizeMenu, usePersonalMenu } from '../platform/menu'
import { useRecentPages } from '../platform/recent'
import { useSessionInfo } from '../platform/session'
import { useText } from '../platform/useText'
import { Page } from '../shell/Page'
import { CustomizeHome } from './CustomizeHome'
import classes from './HomePage.module.css'
import { RoleCenter } from './RoleCenter'

/** The query key of GET /home: counted afresh each time the page opens. */
export const HOME_KEY = 'home'

/**
 * The start page: the Role Center (cues and KPIs from GET /home), then the
 * user's favourite pages, the pages opened last, and a way to arrange the menu.
 */
export function HomePage(): React.JSX.Element {
  const t = useText()
  const info = useSessionInfo()
  const menu = usePersonalMenu()
  const customize = useOpenCustomizeMenu()
  const { recent } = useRecentPages()
  const router = useRouter()
  const home = useQuery({
    queryKey: [HOME_KEY],
    queryFn: fetchHome,
    // Counts of now: the route's loader asks again on each visit, just before the
    // page shows; not asked a second time on mount.
    staleTime: 5_000
  })
  const [customizing, setCustomizing] = useState(false)
  return (
    <Page
      title={t('welcome', { name: info.user.name })}
      actions={[
        [
          {
            key: 'refresh',
            label: t('refresh'),
            hotkey: 'f5',
            loading: home.isFetching,
            onClick: () => void home.refetch()
          },
          {
            key: 'customizeHome',
            label: `${t('customizeHome')}...`,
            disabled: !home.data,
            onClick: () => setCustomizing(true)
          }
        ]
      ]}
    >
      <CustomizeHome home={home.data} opened={customizing} onClose={() => setCustomizing(false)} />
      <Stack gap="md" mb="lg">
        <RoleCenter home={home} />
      </Stack>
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
