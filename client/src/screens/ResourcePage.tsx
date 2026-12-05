import { Alert } from '@mantine/core'
import { useParams, useSearch } from '@tanstack/react-router'
import type { Condition } from '../api/types'
import { ListScreen } from '../list/ListScreen'
import { overrides } from '../overrides/registry'
import { decodeListFilter, LIST_FILTER_PARAM } from '../platform/drillDown'
import { useResource } from '../platform/meta'
import { useText } from '../platform/useText'

/** One resource's list: the generic one, unless the override registry names another. */
export function ResourceList({
  resourceKey,
  filter,
  filterKey
}: {
  resourceKey: string
  /** The conditions a link opened the list with: its filters, instead of the last view. */
  filter?: Condition[] | null
  /** The filter as the URL has it: another one starts the list afresh. */
  filterKey?: string
}): React.JSX.Element {
  const t = useText()
  const resource = useResource(resourceKey)
  if (!resource) return <Alert color="gray">{t('notInMeta')}</Alert>
  const List = overrides[resource.key]?.list ?? ListScreen
  // Keyed by resource and link: its sort, filters and page start fresh on another.
  return (
    <List
      key={`${resource.key}?${filterKey ?? ''}`}
      resource={resource}
      linkFilter={filter ?? undefined}
    />
  )
}

export function ResourcePage(): React.JSX.Element {
  const { resourceKey } = useParams({ from: '/r/$resourceKey' })
  const search = useSearch({ from: '/r/$resourceKey' })
  const text = search[LIST_FILTER_PARAM]
  return <ResourceList resourceKey={resourceKey} filter={decodeListFilter(text)} filterKey={text} />
}
