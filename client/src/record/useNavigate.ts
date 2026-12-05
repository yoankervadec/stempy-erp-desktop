import { useQueries } from '@tanstack/react-query'
import { countList } from '../api/query'
import type { MetaResource, Row } from '../api/types'
import type { LinkTarget } from '../platform/drillDown'
import { locale } from '../platform/i18n'
import { useLanguage, useMeta } from '../platform/meta'
import { useDrillDown } from '../platform/useDrillDown'
import { useText } from '../platform/useText'
import type { PageAction } from '../shell/Page'

/**
 * A document's Navigate (NAV's): its `navigate` lines, each a list of what the
 * record posted (its journal entries), run with the record as the row. Each line
 * says how many rows it holds (QUERY {path}/count), read when the record opens or
 * is saved; a draft finds none. Null when the resource has none or the record is
 * not stored yet.
 */
export function useNavigateAction(
  resource: MetaResource,
  record: Row | null,
  /** The record's version: a save or an action counts again. */
  version: unknown
): PageAction | null {
  const t = useText()
  const language = useLanguage()
  const meta = useMeta()
  const drill = useDrillDown()
  const lines = (record ? (resource.navigate ?? []) : [])
    .map((n) => ({ label: n.label, target: drill.resolve(n.link, { row: record }) }))
    .filter(
      (n): n is { label: string; target: LinkTarget & { kind: 'list' } } =>
        n.target?.kind === 'list'
    )
  const counts = useQueries({
    queries: lines.map((n) => {
      const target = meta.resources.find((r) => r.key === n.target.resource)!
      return {
        queryKey: ['count', target.key, n.target.where, version],
        queryFn: () => countList(target, { where: { and: n.target.where } }),
        retry: false
      }
    })
  })
  if (lines.length === 0) return null
  const number = new Intl.NumberFormat(locale(language))
  return {
    key: 'navigate',
    label: t('navigate'),
    onClick: () => {},
    items: lines.map((n, i) => {
      const c = counts[i]?.data
      const count = c ? ` (${number.format(c.count)}${c.more ? '+' : ''})` : ''
      return {
        key: `navigate:${i}`,
        label: `${n.label}${count}`,
        onClick: () => drill.open(n.target)
      }
    })
  }
}
