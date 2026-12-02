import { Button, Group, Modal, SegmentedControl, Stack, Text } from '@mantine/core'
import { DENSITIES, useDisplay, ZOOM_STEPS, type Density } from '../platform/display'
import { useIsTopModal } from '../platform/modalStack'
import { useText } from '../platform/useText'
import { CommandLayer } from './CommandBar'

/** The user's display settings: zoom and density, applied as they are picked. */
export function DisplayDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const { zoom, density, setZoom, setDensity } = useDisplay()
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
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} data-autofocus>
            {t('close')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
