import { Button, Checkbox, Group, Modal, ScrollArea, Stack, Text } from '@mantine/core'
import type { HomeResponse } from '../api/types'
import { useIsTopModal } from '../platform/modalStack'
import { usePreference } from '../platform/preferences'
import { useText } from '../platform/useText'
import { CommandLayer } from '../shell/CommandBar'
import { MoveButtons } from '../shell/CustomizeMenu'
import menuClasses from '../shell/CustomizeMenu.module.css'
import {
  HOME_CHOICES_KEY,
  isHomeChoices,
  moveCue,
  NO_HOME_CHOICES,
  orderedCues,
  toggleHidden
} from './homeLayout'

/** Which cues and KPIs the home page shows, and the cues' order in each module. */
export function CustomizeHome({
  home,
  opened,
  onClose
}: {
  home: HomeResponse | undefined
  opened: boolean
  onClose: () => void
}): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal(opened)
  const [choices, setChoices] = usePreference(HOME_CHOICES_KEY, NO_HOME_CHOICES, isHomeChoices)
  const shown = (key: string): boolean => !choices.hidden.includes(key)

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t('customizeHome')}
      size="md"
      centered
      closeOnEscape={top}
    >
      {opened && <CommandLayer actions={[]} level="modal" />}
      <ScrollArea.Autosize mah="60vh" type="auto">
        <Stack gap="sm">
          {home?.groups.map((g) => {
            const cues = orderedCues(g.cues, choices)
            return (
              <section key={g.module} className={menuClasses.module}>
                <Text className={menuClasses.moduleTitle}>{g.label}</Text>
                {(g.kpis ?? []).map((k) => (
                  <Group key={k.key} className={menuClasses.row} wrap="nowrap">
                    <Checkbox
                      label={k.label}
                      checked={shown(k.key)}
                      onChange={() => setChoices((c) => toggleHidden(c, k.key))}
                    />
                  </Group>
                ))}
                {cues.map((c, i) => (
                  <Group
                    key={c.key}
                    className={menuClasses.row}
                    justify="space-between"
                    wrap="nowrap"
                  >
                    <Checkbox
                      label={c.label}
                      checked={shown(c.key)}
                      onChange={() => setChoices((x) => toggleHidden(x, c.key))}
                    />
                    <MoveButtons
                      label={c.label}
                      first={i === 0}
                      last={i === cues.length - 1}
                      onMove={(step) => setChoices((x) => moveCue(x, g.cues, c.key, step))}
                    />
                  </Group>
                ))}
              </section>
            )
          })}
        </Stack>
      </ScrollArea.Autosize>
      <Group justify="space-between" mt="md">
        <Button variant="default" onClick={() => setChoices(undefined)}>
          {t('resetHome')}
        </Button>
        <Button onClick={onClose}>{t('close')}</Button>
      </Group>
    </Modal>
  )
}
