import { Autocomplete, Text, type AutocompleteProps } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { queryList } from '../api/query'
import type { FilterNode, ParamLookup, Row } from '../api/types'
import { useResource } from '../platform/meta'

const PAGE = 20

/** A value at a dotted path of a row. */
function at(row: Row, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (o, key) =>
        o !== null && typeof o === 'object' ? (o as Record<string, unknown>)[key] : undefined,
      row
    )
}

function text(value: unknown): string {
  return value === null || value === undefined ? '' : String(value)
}

export interface LookupInputProps extends Omit<
  AutocompleteProps,
  'data' | 'value' | 'onChange' | 'filter' | 'renderOption'
> {
  lookup: ParamLookup
  /** The narrowing conditions, with the other params' current values (see lookupWhere). */
  where: FilterNode | undefined
  value: string
  onChange: (value: string) => void
}

/**
 * A text param that names a record by one of its fields (an account number):
 * typing stays free, and the rows of the lookup's resource are offered under it,
 * searched on the server and narrowed by the lookup's conditions. Picking one
 * puts its `field` in the param.
 */
export function LookupInput({
  lookup,
  where,
  value,
  onChange,
  ...props
}: LookupInputProps): React.JSX.Element {
  const target = useResource(lookup.resource)
  const [debounced] = useDebouncedValue(value.trim(), 250)
  const term = target?.searchable ? debounced.slice(0, 100) : ''

  const rows = useQuery({
    queryKey: ['lookup-options', lookup.resource, where ?? null, term],
    queryFn: () =>
      queryList(target!, {
        sort: target!.defaultSort,
        page: { limit: PAGE },
        ...(where ? { where } : {}),
        ...(term ? { search: term } : {})
      }),
    enabled: !!target,
    placeholderData: keepPreviousData,
    staleTime: 30_000
  })

  // Each row by the value it puts in the param, named by its title and subtitle
  // when those say more than the value itself.
  const options = new Map<string, string>()
  for (const row of rows.data?.data ?? []) {
    const v = text(at(row, lookup.field))
    if (v === '' || options.has(v)) continue
    const names = [target!.title, target!.subtitle]
      .filter((f): f is string => !!f && f !== lookup.field)
      .map((f) => text(row[f]))
      .filter((s) => s !== '' && s !== v)
    options.set(v, names.join(' - '))
  }

  return (
    <Autocomplete
      {...props}
      data={[...options.keys()]}
      // The server searched when it can; otherwise Mantine filters the rows loaded.
      {...(target?.searchable ? { filter: ({ options: o }) => o } : {})}
      value={value}
      onChange={onChange}
      // A page opens on its first parameter: the list waits for typing (or Alt+Down).
      openOnFocus={false}
      renderOption={({ option }) => {
        const name = options.get(option.value)
        return (
          <Text size="xs" span>
            {option.value}
            {name && (
              <Text size="xs" c="dimmed" span ml={8}>
                {name}
              </Text>
            )}
          </Text>
        )
      }}
    />
  )
}
