import { Text } from '@mantine/core'
import type { MetaField, Row } from '../api/types'
import { FieldInput } from '../fields/FieldInput'
import { formatValue } from '../platform/format'
import { useLanguage } from '../platform/meta'
import { useDrillDown } from '../platform/useDrillDown'
import classes from './ListCell.module.css'
import { canEditInList, useListEditorContext } from './useListEditor'

/**
 * One cell of a list: the formatted value, or its input while the list is in
 * edit mode. A component of its own, so the columns stay fixed and an input
 * keeps its focus while the user types.
 */
export function ListCell({ field, row }: { field: MetaField; row: Row }): React.JSX.Element {
  const language = useLanguage()
  const editor = useListEditorContext()
  const drill = useDrillDown()

  if (editor?.editing && canEditInList(field)) {
    const message = editor.problem(row)?.fields[field.name]
    return (
      <div title={message}>
        <FieldInput
          field={field}
          compact
          value={editor.value(row, field)}
          onChange={(v) => editor.setValue(row, field, v)}
          error={message ? true : undefined}
          row={row}
        />
      </div>
    )
  }

  const text = formatValue(field, row[field.name], row, language)
  const ref = field.type === 'reference' ? row._refs?.[field.name] : undefined
  const deleted = !!ref?.deleted
  // Disabled: still valid on this row, no longer offered in pickers.
  const disabled = !deleted && !!ref?.disabled
  // A value that leads somewhere (its field's drillDown): a link to it. Ctrl / Cmd and
  // Shift+click select rows as anywhere else.
  const target = field.drillDown && text !== '' ? drill.resolve(field.drillDown, { row }) : null
  if (target) {
    return (
      <span
        className={classes.drill}
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) return
          e.stopPropagation()
          drill.open(target)
        }}
      >
        {text}
      </span>
    )
  }
  if (deleted || disabled) {
    return (
      <Text span size="sm" td={deleted ? 'line-through' : undefined} c="dimmed">
        {text}
      </Text>
    )
  }
  return <>{text}</>
}
