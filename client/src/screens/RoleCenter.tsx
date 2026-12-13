import { Loader, Text, UnstyledButton } from '@mantine/core'
import { isNewWindowClick } from '../platform/hotkeys'
import type { UseQueryResult } from '@tanstack/react-query'
import type { HomeResponse, Kpi } from '../api/types'
import { formatValue } from '../platform/format'
import { locale } from '../platform/i18n'
import { useLanguage } from '../platform/meta'
import { usePreference } from '../platform/preferences'
import { useDrillDown } from '../platform/useDrillDown'
import { useText } from '../platform/useText'
import { ErrorAlert } from '../shell/ErrorAlert'
import {
  cueCount,
  HOME_CHOICES_KEY,
  isHomeChoices,
  NO_HOME_CHOICES,
  shownGroups
} from './homeLayout'
import classes from './HomePage.module.css'

function kpiText(k: Kpi, language: 'fr' | 'en'): string {
  return formatValue(
    {
      name: k.key,
      type: k.type,
      format: k.format ?? undefined,
      ...(k.currency ? { currency: k.currency } : {})
    },
    k.value,
    undefined,
    language
  )
}

/**
 * The Role Center (NAV's): per module, its KPIs and its cues, each a count of a
 * filtered list that a click opens (Cmd+click, Ctrl+click: in a window of its own). The
 * server counts; the user hides and orders (`home.cues`).
 */
export function RoleCenter({ home }: { home: UseQueryResult<HomeResponse> }): React.JSX.Element {
  const t = useText()
  const language = useLanguage()
  const drill = useDrillDown()
  const [choices] = usePreference(HOME_CHOICES_KEY, NO_HOME_CHOICES, isHomeChoices)
  const number = new Intl.NumberFormat(locale(language))

  if (home.error) return <ErrorAlert error={home.error} onRetry={() => void home.refetch()} />
  if (!home.data) return <Loader size="sm" />
  const groups = shownGroups(home.data.groups, choices)
  if (groups.length === 0) {
    return (
      <Text c="dimmed" size="sm">
        {t('noCues')}
      </Text>
    )
  }
  return (
    <>
      {groups.map((g) => (
        <section key={g.module} data-module={g.module}>
          <Text className={classes.sectionTitle} mb={4}>
            {g.label}
          </Text>
          <div className={classes.cues}>
            {g.kpis.map((k) => {
              const target = drill.resolve(k.link, {})
              return (
                <UnstyledButton
                  key={k.key}
                  className={`${classes.cue} ${classes.kpi}`}
                  disabled={!target}
                  onClick={(e) => target && drill.open(target, { newWindow: isNewWindowClick(e) })}
                >
                  <Text className={classes.kpiValue}>{kpiText(k, language)}</Text>
                  <Text size="xs" c="dimmed" truncate>
                    {k.label}
                  </Text>
                </UnstyledButton>
              )
            })}
            {g.cues.map((c) => {
              const target = drill.resolve(c.link, {})
              return (
                <UnstyledButton
                  key={c.key}
                  data-cue={c.key}
                  className={classes.cue}
                  disabled={!target}
                  onClick={(e) => target && drill.open(target, { newWindow: isNewWindowClick(e) })}
                >
                  <Text className={classes.cueCount}>{cueCount(c, number.format)}</Text>
                  <Text size="xs" c="dimmed" truncate>
                    {c.label}
                  </Text>
                </UnstyledButton>
              )
            })}
          </div>
        </section>
      ))}
    </>
  )
}
