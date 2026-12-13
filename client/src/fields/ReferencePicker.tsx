import { Select, Text, type ComboboxItem, type SelectProps } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { ApiError } from '../api/client'
import { queryList } from '../api/query'
import { recordQueryKey } from '../api/records'
import { useText } from '../platform/useText'
import { useRecordStack } from '../record/recordStackContext'
import type { RefTitle, ResourceKey, Row } from '../api/types'
import { useResource } from '../platform/meta'
import { codeLookups } from '../overrides/codeLookup'
import classes from './ReferencePicker.module.css'

const PAGE = 20
/** The dropdown's width, whatever the field's or cell's: room for a number and a name. */
const DROPDOWN_WIDTH = 360
/** The "+ New ..." option's value: never an id. */
const NEW_OPTION = '__new__'

/** A row's name by the target resource's hints (title, subtitle). */
function refOf(row: Row, title: string, subtitle: string | null, idField: string): RefTitle {
  const id = row[idField] as number
  const t = row[title]
  const s = subtitle ? row[subtitle] : null
  return {
    id,
    title: t === null || t === undefined ? String(id) : String(t),
    subtitle: s === null || s === undefined ? null : String(s)
  }
}

/** What an option is searched by (when Mantine filters): its title and subtitle. */
function optionLabel(ref: RefTitle): string {
  return ref.subtitle ? `${ref.title} - ${ref.subtitle}` : ref.title
}

export interface ReferencePickerProps extends Omit<
  SelectProps,
  'data' | 'value' | 'onChange' | 'searchable' | 'filter'
> {
  /** The target resource's key (a field's `ref`). */
  resource: ResourceKey
  value: number | null
  /** The selected row's name, so the input shows it before any search ran (from `_refs`). */
  selected?: RefTitle | null
  onChange: (id: number | null, ref: RefTitle | null) => void
  /**
   * Offer "+ New <record>" last, when the user may create one: it opens a blank one
   * over what is open, and once created, it is the value (as in Business Central).
   */
  allowCreate?: boolean
}

/** The message of a failed code lookup, with its request id unless the code is just unknown. */
function lookupError(e: unknown): string {
  if (!(e instanceof ApiError)) return String(e)
  return e.code === 'NOT_FOUND' || !e.requestId ? e.message : `${e.message} (${e.requestId})`
}

/**
 * Picks one record of another resource, searched on the server (QUERY with
 * "search"). The options show each row's title and subtitle ("CA000002 - Blanche
 * Kervadec") in a dropdown of a fixed width; once picked, the input shows the title
 * only ("CA000002"), as a read-only value does. A target that isn't searchable lists
 * its first rows in its own order.
 *
 * A target with a code lookup (overrides/codeLookup.ts: products) also takes a
 * code: Enter on typed text the user did not arrow through asks the server what
 * it names (a barcode, a product number) and picks that. A scanner types the
 * code and Enter faster than the search runs, so the options are never trusted
 * then. Once picked, the Enter goes on to the field's own handlers (quick
 * entry: the next field or cell), as a typed value's would.
 */
export function ReferencePicker({
  resource: key,
  value,
  selected,
  onChange,
  allowCreate,
  ...props
}: ReferencePickerProps): React.JSX.Element {
  const t = useText()
  const target = useResource(key)
  const stack = useRecordStack()
  const queryClient = useQueryClient()
  const canCreate = !!allowCreate && !!stack && !!target?.can.create
  const [search, setSearch] = useState('')
  const [debounced] = useDebouncedValue(search, 250)
  const [picked, setPicked] = useState<RefTitle | null>(selected ?? null)
  // Controlled, so a code picked by Enter can close it (the option click does otherwise).
  const [opened, setOpened] = useState(false)
  const codeLookup = codeLookups[key]
  /** The user moved through the options since typing: Enter picks the highlighted one. */
  const navigated = useRef(false)
  const looking = useRef(false)
  // While the input shows the picked option's label, it is not a search.
  const term = picked && debounced === picked.title ? '' : debounced.trim()

  const rows = useQuery({
    queryKey: ['ref-options', key, target?.searchable ? term : ''],
    queryFn: () =>
      queryList(target!, {
        // Disabled rows are not offered anew (422 DISABLED); one already chosen
        // stays shown as the current value. ARCHITECTURE 35.5.
        ...(target!.enabledField
          ? { where: { field: target!.enabledField, op: 'equals', value: true } }
          : {}),
        sort: target!.defaultSort,
        page: { limit: PAGE },
        ...(target!.searchable && term ? { search: term.slice(0, 100) } : {})
      }),
    enabled: !!target,
    placeholderData: keepPreviousData,
    staleTime: 30_000
  })

  const refs = (rows.data?.data ?? []).map((row) =>
    refOf(row, target!.title, target!.subtitle, target!.idField)
  )
  // A value set from outside (a paste) is named once the row's _refs bring its title.
  const current =
    value == null
      ? null
      : (refs.find((r) => r.id === value) ??
        (picked?.id === value ? picked : null) ??
        (selected?.id === value ? selected : null))
  if (current && !refs.some((r) => r.id === current.id)) refs.unshift(current)

  /** Enter on a typed code: resolved by the server, before the options see the key. */
  const onKeyDownCapture = (e: React.KeyboardEvent<HTMLElement>): void => {
    if (!codeLookup) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') navigated.current = true
    if (e.key !== 'Enter' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const code = search.trim()
    if (navigated.current || code === '' || (current && search === current.title)) return
    e.preventDefault()
    e.stopPropagation()
    if (looking.current) return
    looking.current = true
    const input = e.target as HTMLInputElement
    codeLookup(code)
      .then((ref) => {
        setPicked(ref)
        setSearch(ref.title)
        setOpened(false)
        onChange(ref.id, ref)
        // Once the dropdown is closed: the Enter the field's own handlers expect.
        // Only `key` is set, so the options (which read `code`) ignore it.
        setTimeout(() => {
          if (document.activeElement === input) {
            input.dispatchEvent(
              new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
            )
          }
        }, 0)
      })
      .catch((err: unknown) => {
        notifications.show({ color: 'red', message: lookupError(err) })
        // The next scan replaces it.
        input.select()
      })
      .finally(() => {
        looking.current = false
      })
  }

  const subtitles = new Map(refs.map((r) => [String(r.id), r.subtitle]))
  const searchLabels = new Map(refs.map((r) => [String(r.id), optionLabel(r).toLowerCase()]))

  return (
    <Select
      {...props}
      comboboxProps={{
        transitionProps: { duration: 0 },
        width: DROPDOWN_WIDTH,
        position: 'bottom-start',
        ...props.comboboxProps
      }}
      classNames={{ option: classes.option }}
      renderOption={({ option }) => {
        const subtitle = subtitles.get(option.value)
        return (
          <Text size="xs" span>
            {option.label}
            {subtitle && (
              <Text size="xs" c="dimmed" span ml={8}>
                {subtitle}
              </Text>
            )}
          </Text>
        )
      }}
      onKeyDownCapture={onKeyDownCapture}
      dropdownOpened={opened}
      onDropdownOpen={() => {
        setOpened(true)
        props.onDropdownOpen?.()
      }}
      onDropdownClose={() => {
        setOpened(false)
        props.onDropdownClose?.()
      }}
      searchable
      clearable={props.clearable ?? !props.required}
      data={[
        ...refs.map((r) => ({ value: String(r.id), label: r.title })),
        ...(canCreate
          ? [{ value: NEW_OPTION, label: `+ ${t('newOf', { label: target!.labelOne })}` }]
          : [])
      ]}
      // The server filters when it can; otherwise Mantine filters the rows loaded.
      // Mantine's own filter would look at the title only: the name counts too.
      filter={({ options, search: text }) => {
        const q = text.trim().toLowerCase()
        if (target?.searchable || q === '') return options
        return options.filter((o) => {
          const v = (o as ComboboxItem).value
          return v === NEW_OPTION || (searchLabels.get(v) ?? '').includes(q)
        })
      }}
      value={value == null ? null : String(value)}
      searchValue={search}
      onSearchChange={(text) => {
        navigated.current = false
        setSearch(text)
      }}
      onChange={(v) => {
        if (v === NEW_OPTION) {
          // The value stays as it was until the new record exists.
          setSearch(current ? current.title : '')
          stack!.open(key, null, {
            onCreated: (id) => {
              const row = queryClient.getQueryData<Row>(recordQueryKey(target!, id))
              const ref = row
                ? refOf(row, target!.title, target!.subtitle, target!.idField)
                : { id, title: String(id) }
              setPicked(ref)
              setSearch(ref.title)
              onChange(id, ref)
            }
          })
          return
        }
        const ref = v == null ? null : (refs.find((r) => String(r.id) === v) ?? null)
        setPicked(ref)
        onChange(ref?.id ?? null, ref)
      }}
    />
  )
}
