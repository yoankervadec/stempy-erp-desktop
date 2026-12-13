import { Button, Group, Modal, SegmentedControl, Select, Stack, Text } from '@mantine/core'
import { DATE_FORMATS, displayDate, type DateFormat } from '../platform/dateFormat'
import { DENSITIES, useDisplay, ZOOM_STEPS, type Density } from '../platform/display'
import { useLanguage } from '../platform/meta'
import { useIsTopModal } from '../platform/modalStack'
import { todayInZone } from '../platform/timeZone'
import { useText } from '../platform/useText'
import { CommandLayer } from './CommandBar'

/** The user's display settings: zoom, density and date format, applied as they are picked. */
export function DisplayDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const language = useLanguage()
  const { zoom, density, dateFormat, setZoom, setDensity, setDateFormat } = useDisplay()
  // Each format shown on today's date (the 13th tells day from month).
  const today = todayInZone()
  return (
    <Modal opened onClose={onClose} title={t('display')} centered size="md" closeOnEscape={top}>
      <CommandLayer actions={[]} level="modal" />
      <Stack gap="md">
        <div>
          <Text size="sm" fw={600} mb={4}>
            {t('zoom')}
          </Text>
          <SegmentedControl
            fullWidth
            value={String(zoom)}
            onChange={(v) => setZoom(Number(v))}
            data={ZOOM_STEPS.map((z) => ({ value: String(z), label: `${Math.round(z * 100)} %` }))}
          />
          <Text size="xs" c="dimmed" mt={4}>
            {t('zoomHint')}
          </Text>
        </div>
        <div>
          <Text size="sm" fw={600} mb={4}>
            {t('density')}
          </Text>
          <SegmentedControl
            fullWidth
            value={density}
            onChange={(v) => setDensity(v as Density)}
            data={DENSITIES.map((d) => ({
              value: d,
              label: d === 'compact' ? t('densityCompact') : t('densityComfortable')
            }))}
          />
        </div>
        <Select
          label={t('dateFormat')}
          description={t('dateFormatHint')}
          inputWrapperOrder={['label', 'input', 'description']}
          allowDeselect={false}
          value={dateFormat}
          onChange={(v) => v && setDateFormat(v as DateFormat)}
          data={DATE_FORMATS.map((f) => {
            const sample = displayDate(today, language, f)
            return {
              value: f,
              label: f === 'language' ? `${t('dateFormatLanguage')} (${sample})` : sample
            }
          })}
          comboboxProps={{ withinPortal: false }}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} data-autofocus>
            {t('close')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
