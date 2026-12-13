import { ActionIcon, Button, Group, Table, Text, Title } from '@mantine/core'
import { useEffect, useRef, useState } from 'react'
import { Controller, useFieldArray, useWatch, type Control } from 'react-hook-form'
import type { LayoutCollection, MetaField, Row } from '../api/types'
import { FieldInput } from '../fields/FieldInput'
import { copyCellOf, copyTable } from '../grid/clipboard'
import { useRowsMaxHeight } from '../grid/useRowsMaxHeight'
import { alignOf, formatValue } from '../platform/format'
import { formatHotkey, isHotkey, LINE_DELETE_HOTKEY, LINE_INSERT_HOTKEY } from '../platform/hotkeys'
import { useLanguage, useMeta } from '../platform/meta'
import { useText } from '../platform/useText'
import classes from './CollectionGrid.module.css'
import { isCells, lookupReferences, parseTsv, pastedValue, type RefLookup } from './linePaste'
import {
  canEditCollection,
  canEditColumn,
  isEmptyLine,
  newLineKey,
  toInput,
  toWire,
  sumDecimals,
  type FormLine
} from './values'

type LinesForm = Record<string, FormLine[]>

/** A small cross: remove a line. */
export function RemoveIcon(): React.JSX.Element {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
      <path d="M2 2 L10 10 M10 2 L2 10" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}

/** A cell of the grid: a line's position and a column's. */
interface Cell {
  line: number
  col: number
}

/** The cell an element is in, from the data-line / data-col of its <td>. */
/** Lines in view before the grid scrolls in its own box. */
const MAX_ROWS = 8

function cellOf(target: EventTarget | null): Cell | null {
  const td = (target as HTMLElement | null)?.closest?.('td[data-line]') as HTMLElement | null
  if (!td) return null
  return { line: Number(td.dataset.line), col: Number(td.dataset.col) }
}

/**
 * A document's lines (a collection whose rows come inside the record), edited
 * in place. Columns the server computes are read-only and show the last
 * /calculate answer when there is one. Footer sums add the shown values exactly.
 *
 * As in NAV, an editable collection always ends with an empty line to type a new
 * one in: once it holds something, another empty one follows. Empty lines at the
 * end are never sent (values.ts linesBody), so this one changes nothing.
 *
 * Keyboard, as in NAV: Up / Down move between lines, Enter / Shift+Enter to the next or
 * previous editable cell, Ctrl+Insert / Ctrl+Delete (Cmd+Shift+Enter /
 * Cmd+Shift+Backspace on a Mac) insert a line below or remove the current one.
 * An open dropdown keeps its keys. Cells copied from a spreadsheet paste over the
 * lines from the cell with the focus, adding lines as needed.
 */
export function CollectionGrid({
  collection: c,
  control,
  row,
  parent,
  calculated,
  errorAt
}: {
  collection: LayoutCollection
  control: Control<Record<string, unknown>>
  /** The record as last read (or from /new). */
  row: Row
  /** The header as shown now (recalculated while editing): the lines' currency. */
  parent: Row
  /** The lines of the last /calculate answer, by position. */
  calculated?: Row[]
  errorAt: (path: string) => string | undefined
}): React.JSX.Element {
  const t = useText()
  const language = useLanguage()
  const meta = useMeta()
  const linesControl = control as unknown as Control<LinesForm>
  const { fields, append, insert, remove, replace } = useFieldArray({
    control: linesControl,
    name: c.name,
    // Our lines have their own "id" (the stored line's); keep RHF's key apart.
    keyName: '_rhfKey'
  })
  const lines = (useWatch({ control: linesControl, name: c.name }) ?? []) as FormLine[]
  const editable = canEditCollection(row, c)
  const stored = (row[c.name] as Row[] | undefined) ?? []
  const canAddRemove = editable && !c.fixedRows
  const table = useRef<HTMLTableElement>(null)
  // At most 8 lines in view: more scroll in the grid's own box, header and totals kept.
  const maxHeight = useRowsMaxHeight(table, MAX_ROWS)
  /** The cell to focus once the lines have been drawn (after adding or removing one). */
  const pendingFocus = useRef<Cell | null>(null)
  const [notFound, setNotFound] = useState<string[]>([])

  /** The row a line's references and currencies are named from. */
  const lineRow = (index: number): Row | undefined => {
    const id = lines[index]?.id
    return calculated?.[index] ?? (id == null ? undefined : stored.find((s) => s.id === id))
  }
  /** What a cell shows: the form's value, or the server's computed one. */
  const cellInput = (index: number, name: string, editableCell: boolean): unknown => {
    if (!editableCell && calculated?.[index]) {
      const col = c.columns.find((x) => x.name === name)!
      return toInput(col, calculated[index][name])
    }
    return lines[index]?.[name]
  }
  /** An empty editable cell: what the server fills in when it is left out (description, price...). */
  const filledAt = (index: number, col: MetaField, input: unknown): string | undefined => {
    const line = calculated?.[index]
    if (!line || toWire(col, input) !== null) return undefined
    return formatValue(col, line[col.name], line, language, parent) || undefined
  }
  /** May this line's column be typed in: the column's access, and create-only columns on new lines. */
  const isEditableCell = (index: number, col: MetaField): boolean =>
    canEditColumn(row, c, col) && (lines[index]?.id != null || col.writable.create)

  const blankLine = (): FormLine => {
    const line: FormLine = { _key: newLineKey() }
    for (const col of c.columns) line[col.name] = toInput(col, null)
    return line
  }
  /** The first editable column of a line, for focus. */
  const firstEditable = (index: number): number =>
    Math.max(
      0,
      c.columns.findIndex((col) => isEditableCell(index, col))
    )

  // Focus the cell asked for once it is drawn.
  useEffect(() => {
    const want = pendingFocus.current
    if (!want) return
    const td = table.current?.querySelector(`td[data-line="${want.line}"][data-col="${want.col}"]`)
    const input = td?.querySelector<HTMLElement>(
      'input:not([type=hidden]):not([readonly]), textarea'
    )
    if (!input) return
    pendingFocus.current = null
    input.focus()
    if (input instanceof HTMLInputElement && input.type === 'text') input.select()
  })

  const focusCell = (line: number, col: number): void => {
    pendingFocus.current = { line, col }
    // Already drawn: focus now (the effect runs only after a render).
    const td = table.current?.querySelector(`td[data-line="${line}"][data-col="${col}"]`)
    const input = td?.querySelector<HTMLElement>(
      'input:not([type=hidden]):not([readonly]), textarea'
    )
    if (input) {
      pendingFocus.current = null
      input.focus()
      if (input instanceof HTMLInputElement && input.type === 'text') input.select()
    }
  }

  const addLineAtEnd = (col?: number): void => {
    append(blankLine())
    pendingFocus.current = { line: fields.length, col: col ?? firstEditable(fields.length) }
  }
  const insertLineBelow = (index: number): void => {
    insert(index + 1, blankLine())
    pendingFocus.current = { line: index + 1, col: firstEditable(index + 1) }
  }
  // The empty line at the end: added whenever the last line holds something (the
  // form was read, saved, or the user typed in the empty one). Once per render
  // that needs it: an append shows in `lines` only on the next one.
  const appendingBlank = useRef(false)
  const lastLine = lines[lines.length - 1]
  const endsBlank = !!lastLine && isEmptyLine(c, lastLine)
  useEffect(() => {
    if (!canAddRemove || endsBlank) {
      appendingBlank.current = false
      return
    }
    if (appendingBlank.current) return
    appendingBlank.current = true
    append(blankLine(), { shouldFocus: false })
  })
  /** The lines before the empty ones at the end: what is copied and summed. */
  let filledCount = lines.length
  while (filledCount > 0 && isEmptyLine(c, lines[filledCount - 1])) filledCount--

  const removeLine = (index: number, col: number): void => {
    remove(index)
    const next = Math.min(index, fields.length - 2)
    if (next >= 0) pendingFocus.current = { line: next, col }
  }

  /** The next (step 1) or previous (-1) editable cell, across lines. */
  const stepCell = (from: Cell, step: 1 | -1): Cell | null => {
    let { line, col } = from
    for (;;) {
      col += step
      if (col >= c.columns.length) {
        line++
        col = 0
      } else if (col < 0) {
        line--
        col = c.columns.length - 1
      }
      if (line < 0 || line >= lines.length) return null
      // Enter goes to the cells worth typing in (quick entry), as in the header.
      const column = c.columns[col]
      if (isEditableCell(line, column) && column.quickEntry !== false) return { line, col }
    }
  }

  // Capture phase: decides before the inputs (a closed dropdown opens on ArrowDown).
  const onKeyDownCapture = (e: React.KeyboardEvent): void => {
    const at = cellOf(e.target)
    if (!at || !editable) return
    const native = e.nativeEvent
    if (canAddRemove && isHotkey(native, LINE_INSERT_HOTKEY)) {
      e.preventDefault()
      // Not the record's own shortcuts behind it.
      e.stopPropagation()
      insertLineBelow(at.line)
      return
    }
    if (canAddRemove && isHotkey(native, LINE_DELETE_HOTKEY)) {
      e.preventDefault()
      e.stopPropagation()
      removeLine(at.line, at.col)
      return
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const target = e.target as HTMLElement
    // An open dropdown and a multi-line text keep their keys.
    if (target.getAttribute('aria-expanded') === 'true' || target.tagName === 'TEXTAREA') return
    if (e.key === 'ArrowDown' && !e.shiftKey) {
      e.preventDefault()
      e.stopPropagation()
      if (at.line < lines.length - 1) focusCell(at.line + 1, at.col)
      else if (canAddRemove && !isEmptyLine(c, lines[at.line])) addLineAtEnd(at.col)
    } else if (e.key === 'ArrowUp' && !e.shiftKey) {
      e.preventDefault()
      e.stopPropagation()
      if (at.line > 0) focusCell(at.line - 1, at.col)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      const next = stepCell(at, e.shiftKey ? -1 : 1)
      if (next) focusCell(next.line, next.col)
      else if (!e.shiftKey && canAddRemove && !isEmptyLine(c, lines[at.line])) addLineAtEnd()
      else if (e.shiftKey) {
        // Before the first cell: back up to the header's last quick-entry field.
        const stops = table.current?.closest('form')?.querySelectorAll('[data-quick]')
        const last = stops?.[stops.length - 1]
        last
          ?.querySelector<HTMLElement>('input:not([type=hidden]):not([readonly]), textarea')
          ?.focus()
      }
    }
  }

  /** Cells from a spreadsheet: spread over the lines from the focused cell, positionally. */
  const onPaste = async (e: React.ClipboardEvent): Promise<void> => {
    const at = cellOf(e.target)
    const text = e.clipboardData.getData('text/plain')
    if (!at || !editable || !isCells(text)) return // One value: the input's own paste.
    e.preventDefault()
    const pasted = parseTsv(text)
    const next = lines.map((l) => ({ ...l }))
    const lookups: { line: number; col: MetaField; lookup: RefLookup }[] = []
    pasted.forEach((cells, i) => {
      const index = at.line + i
      if (index >= next.length) {
        if (!canAddRemove) return
        next.push(blankLine())
      }
      cells.forEach((value, j) => {
        const col = c.columns[at.col + j]
        // A column that can't be typed in takes nothing (a copied amount, a line no.).
        // A line added here is new: its create-only columns take values.
        if (!col || !isEditableCell(index, col)) return
        if (col.type === 'reference') {
          const target = meta.resources.find((r) => r.key === col.ref)
          const title = value.trim()
          if (target && title) lookups.push({ line: index, col, lookup: { target, title } })
          else next[index][col.name] = toInput(col, null)
        } else {
          next[index][col.name] = pastedValue(col, value)
        }
      })
    })
    const missing: string[] = []
    if (lookups.length > 0) {
      const ids = await lookupReferences(lookups.map((l) => l.lookup))
      for (const { line, col, lookup } of lookups) {
        const id = ids.get(`${lookup.target.key}|${lookup.title}`)
        next[line][col.name] = id ?? toInput(col, null)
        if (id === undefined && !missing.includes(lookup.title)) missing.push(lookup.title)
      }
    }
    setNotFound(missing)
    replace(next)
    pendingFocus.current = at
  }

  /** Every line as shown (the form's values, the server's computed ones), as a table. */
  const copyLines = (): void => {
    void copyTable({
      columns: c.columns.map((col) => ({ label: col.label, align: alignOf(col.type) })),
      rows: lines.slice(0, filledCount).map((_, index) =>
        c.columns.map((col) => {
          // As shown: an empty cell the server fills (description, price) copies its value.
          const typed = toWire(col, cellInput(index, col.name, isEditableCell(index, col)))
          const wire = typed ?? calculated?.[index]?.[col.name] ?? null
          return copyCellOf(col, wire, lineRow(index), language, parent)
        })
      )
    })
  }

  return (
    <div>
      <Group justify="space-between" mb={4}>
        <Title order={5}>{c.label}</Title>
        <Group gap="xs">
          {filledCount > 0 && (
            <Button size="xs" variant="default" onClick={copyLines}>
              {t('copyLines')}
            </Button>
          )}
        </Group>
      </Group>
      {notFound.length > 0 && (
        <Text size="sm" c="red" mb={4}>
          {t('pasteNotFound', { values: notFound.join(', ') })}
        </Text>
      )}
      <Table.ScrollContainer
        minWidth={c.columns.length * 140}
        maxHeight={maxHeight}
        // The sideways scrollbar shows whenever columns are cut, not only on hover.
        scrollAreaProps={{ type: 'auto' }}
      >
        <Table
          ref={table}
          stickyHeader
          stickyHeaderOffset={0}
          className={classes.lines}
          data-collection={c.name}
          onKeyDownCapture={onKeyDownCapture}
          onPaste={(e) => void onPaste(e)}
        >
          <Table.Thead>
            <Table.Tr>
              {c.columns.map((col) => (
                <Table.Th
                  key={col.name}
                  style={{ textAlign: alignOf(col.type), whiteSpace: 'nowrap' }}
                >
                  {col.label}
                </Table.Th>
              ))}
              {canAddRemove && <Table.Th w={40} />}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {fields.map((item, index) => (
              <Table.Tr key={item._rhfKey}>
                {c.columns.map((col, colIndex) => {
                  const editableCell = isEditableCell(index, col)
                  const path = `${c.name}.${index}.${col.name}`
                  return (
                    <Table.Td key={col.name} data-line={index} data-col={colIndex}>
                      {editableCell ? (
                        <Controller
                          control={control}
                          name={path}
                          render={({ field }) => (
                            <FieldInput
                              compact
                              field={col}
                              value={field.value}
                              onChange={field.onChange}
                              onBlur={field.onBlur}
                              row={lineRow(index)}
                              parent={parent}
                              filled={filledAt(index, col, field.value)}
                              error={errorAt(path)}
                            />
                          )}
                        />
                      ) : (
                        <FieldInput
                          compact
                          readOnly
                          field={col}
                          value={cellInput(index, col.name, false)}
                          onChange={() => {}}
                          row={lineRow(index)}
                          parent={parent}
                          error={errorAt(path)}
                        />
                      )}
                    </Table.Td>
                  )
                })}
                {canAddRemove && (
                  <Table.Td className={classes.remove}>
                    {/* The empty line at the end is where a new one is typed: nothing to remove. */}
                    {!(index === fields.length - 1 && isEmptyLine(c, lines[index])) && (
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        aria-label={t('removeLine')}
                        title={`${t('removeLine')} - ${formatHotkey(LINE_DELETE_HOTKEY)}`}
                        tabIndex={-1}
                        onClick={() => remove(index)}
                      >
                        <RemoveIcon />
                      </ActionIcon>
                    )}
                  </Table.Td>
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
          {c.footerSums.length > 0 && filledCount > 0 && (
            <Table.Tfoot>
              <Table.Tr>
                {c.columns.map((col) => {
                  if (!c.footerSums.includes(col.name)) return <Table.Td key={col.name} />
                  const editableCol = canEditColumn(row, c, col)
                  const sum = sumDecimals(
                    fields.map((_, i) => toWire(col, cellInput(i, col.name, editableCol)))
                  )
                  return (
                    <Table.Td key={col.name} style={{ textAlign: 'right' }}>
                      <Text fw={700} size="sm">
                        {sum == null ? '' : formatValue(col, sum, lineRow(0), language, parent)}
                      </Text>
                    </Table.Td>
                  )
                })}
                {canAddRemove && <Table.Td />}
              </Table.Tr>
            </Table.Tfoot>
          )}
        </Table>
      </Table.ScrollContainer>
    </div>
  )
}
