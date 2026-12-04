import { Button, Group, Modal, Select, Text, TextInput } from '@mantine/core'
import { useState } from 'react'
import { useIsTopModal } from '../platform/modalStack'
import { useText } from '../platform/useText'
import { CommandLayer } from '../shell/CommandBar'
import { ConfirmDialog } from '../shell/ConfirmDialog'
import { MAX_PRESET_NAME, MAX_PRESETS, type ReportPreset } from './presets'

export interface PresetsControl {
  presets: ReportPreset[]
  /** The preset the form was last filled from; null: none. */
  activeId: string | null
  /** The form no longer holds exactly the active preset's values. */
  modified: boolean
  /** Fills the form with a preset's values (null: picks none, the form stays). */
  select: (id: string | null) => void
  saveAs: (name: string) => void
  save: () => void
  rename: (name: string) => void
  remove: () => void
}

/** A preset's name, asked in a small dialog: Enter keeps it, Escape gives up. */
function NameDialog({
  initial,
  onDone,
  onCancel
}: {
  initial: string
  onDone: (name: string) => void
  onCancel: () => void
}): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const [name, setName] = useState(initial)
  const ok = name.trim().length > 0
  return (
    <Modal opened onClose={onCancel} title={t('presets')} centered size="sm" closeOnEscape={top}>
      <CommandLayer actions={[]} level="modal" />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          // Rendered in a portal, but React bubbles it to the report's form: not a run.
          e.stopPropagation()
          if (ok) onDone(name.trim())
        }}
      >
        <TextInput
          label={t('presetName')}
          data-autofocus
          maxLength={MAX_PRESET_NAME}
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
        />
        <Group gap="xs" justify="flex-end" mt="md">
          <Button variant="default" onClick={onCancel}>
            {t('cancel')}
          </Button>
          <Button type="submit" disabled={!ok}>
            {t('ok')}
          </Button>
        </Group>
      </form>
    </Modal>
  )
}

/**
 * The report's saved parameter sets, above its parameters: pick one to fill the
 * form (it does not run), save the form as a new one or over the one picked,
 * rename or delete it.
 */
export function PresetsBar({ control }: { control: PresetsControl }): React.JSX.Element {
  const t = useText()
  const { presets, activeId, modified } = control
  const active = presets.find((p) => p.id === activeId)
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null)
  const [deleting, setDeleting] = useState(false)
  const full = presets.length >= MAX_PRESETS

  return (
    <Group gap="xs" align="flex-end" wrap="wrap" mb="sm">
      <Select
        label={t('presets')}
        placeholder={t('presetNone')}
        w={220}
        clearable
        searchable={presets.length > 8}
        data={presets.map((p) => ({ value: p.id, label: p.name }))}
        value={activeId}
        // Picked again, the one already chosen fills the form again (its values back).
        allowDeselect={false}
        onOptionSubmit={(id) => control.select(id)}
        onChange={(id) => {
          if (id === null) control.select(null)
        }}
        nothingFoundMessage={t('presetNone')}
      />
      {active && modified && (
        <Text size="xs" c="dimmed" fs="italic" pb={6}>
          {t('viewModified')}
        </Text>
      )}
      <Group gap={0} pb={2}>
        {active && modified && (
          <Button variant="subtle" color="dark" onClick={control.save}>
            {t('saveView')}
          </Button>
        )}
        <Button
          variant="subtle"
          color="dark"
          disabled={full}
          title={full ? t('tooManyPresets', { max: MAX_PRESETS }) : undefined}
          onClick={() => setNaming('new')}
        >
          {t('saveViewAs')}
        </Button>
        {active && (
          <>
            <Button variant="subtle" color="dark" onClick={() => setNaming('rename')}>
              {t('renameView')}
            </Button>
            <Button variant="subtle" color="dark" onClick={() => setDeleting(true)}>
              {t('deleteView')}
            </Button>
          </>
        )}
      </Group>

      {naming && (
        <NameDialog
          initial={naming === 'rename' ? (active?.name ?? '') : ''}
          onCancel={() => setNaming(null)}
          onDone={(name) => {
            if (naming === 'rename') control.rename(name)
            else control.saveAs(name)
            setNaming(null)
          }}
        />
      )}
      <ConfirmDialog
        opened={deleting}
        title={t('deletePresetTitle')}
        confirmLabel={t('deleteView')}
        danger
        onConfirm={() => {
          setDeleting(false)
          control.remove()
        }}
        onCancel={() => setDeleting(false)}
      >
        {t('deletePresetBody', { name: active?.name ?? '' })}
      </ConfirmDialog>
    </Group>
  )
}
