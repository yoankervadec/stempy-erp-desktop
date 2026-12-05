import { Anchor, Loader, Text, UnstyledButton } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { callJson } from '../api/client'
import { queryList, sortOrDefault } from '../api/query'
import type { FactBox, Id, MetaResource, Row } from '../api/types'
import { formatValue } from '../platform/format'
import type { LinkTarget } from '../platform/drillDown'
import { useLanguage, useMeta } from '../platform/meta'
import { useDrillDown } from '../platform/useDrillDown'
import { useText } from '../platform/useText'
import { figureText } from '../report/figures'
import { ErrorAlert } from '../shell/ErrorAlert'
import classes from './FactBoxPane.module.css'

type ReportTarget = Extract<LinkTarget, { kind: 'report' }>
type ListTarget = Extract<LinkTarget, { kind: 'list' }>

/** What a link to open looks like: link text, Shift+click in a window of its own. */
function Drill({
  target,
  children
}: {
  target: LinkTarget | null
  children: string
}): React.JSX.Element {
  const drill = useDrillDown()
  if (!target || children === '') return <>{children}</>
  return (
    <UnstyledButton
      className={classes.drill}
      onClick={(e) => drill.open(target, { newWindow: e.shiftKey })}
    >
      {children}
    </UnstyledButton>
  )
}

/** A report's figures, as label and value lines (a figures-only report: no rows). */
function ReportBox({
  target,
  version
}: {
  target: ReportTarget
  version: unknown
}): React.JSX.Element | null {
  const meta = useMeta()
  const language = useLanguage()
  const drill = useDrillDown()
  const report = meta.reports.find((r) => r.key === target.report)!
  // A report with a required parameter left empty is not asked (a record not saved yet).
  const ready = report.params.every((p) => !p.required || target.params[p.name] !== undefined)
  const answer = useQuery({
    queryKey: ['factbox', 'report', report.key, target.params, version],
    queryFn: () =>
      callJson<Record<string, unknown>>({ method: 'GET', path: report.path, query: target.params }),
    enabled: ready,
    retry: false
  })
  if (!ready) return null
  if (answer.error) return <ErrorAlert error={answer.error} />
  if (!answer.data) return <Loader size="xs" />
  const data = answer.data
  return (
    <dl className={classes.figures}>
      {report.figures.map((f) => (
        <div key={f.path} className={classes.figure}>
          <dt>{f.label}</dt>
          <dd>
            <Drill target={drill.resolve(f.drillDown, { row: data, params: target.params })}>
              {figureText(f, data, language)}
            </Drill>
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** The first rows of a filtered list, in the FactBox's columns, and "See all". */
function ListBox({
  box,
  target,
  version
}: {
  box: FactBox
  target: ListTarget
  version: unknown
}): React.JSX.Element {
  const t = useText()
  const meta = useMeta()
  const language = useLanguage()
  const drill = useDrillDown()
  const resource = meta.resources.find((r) => r.key === target.resource)!
  const fields = (box.columns ?? resource.listColumns)
    .map((name) => resource.fields.find((f) => f.name === name))
    .filter((f) => !!f)
  const rows = useQuery({
    queryKey: ['factbox', 'list', resource.key, target.where, box.limit, version],
    queryFn: () =>
      queryList(resource, {
        where: { and: target.where },
        sort: sortOrDefault(resource, undefined),
        page: { limit: box.limit ?? 5 }
      }),
    retry: false
  })
  if (rows.error) return <ErrorAlert error={rows.error} />
  if (!rows.data) return <Loader size="xs" />
  return (
    <>
      {rows.data.data.length === 0 ? (
        <Text size="xs" c="dimmed">
          {t('noRows')}
        </Text>
      ) : (
        <table className={classes.rows}>
          <tbody>
            {rows.data.data.map((row: Row) => (
              <tr key={String(row.id)}>
                {fields.map((f, i) => {
                  const text = formatValue(f, row[f.name], row, language)
                  return (
                    <td
                      key={f.name}
                      title={text}
                      data-shrink={
                        i > 0 && f.type !== 'decimal' && f.type !== 'integer' ? true : undefined
                      }
                      data-align={f.type === 'decimal' ? 'right' : undefined}
                    >
                      {i === 0 ? (
                        <Drill
                          target={{ kind: 'record', resource: resource.key, id: row.id as Id }}
                        >
                          {text}
                        </Drill>
                      ) : (
                        text
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Anchor
        component="button"
        size="xs"
        mt={4}
        onClick={(e: React.MouseEvent) => drill.open(target, { newWindow: e.shiftKey })}
      >
        {t('seeAll')}
      </Anchor>
    </>
  )
}

/**
 * The FactBoxes beside a record (NAV's FactBox pane): panels the server lists in
 * `layout.factboxes`, each a report's figures or a short list, filled from the
 * record as last saved. They are asked again when it is saved (`version`).
 */
export function FactBoxPane({
  resource,
  record
}: {
  resource: MetaResource
  record: Row
}): React.JSX.Element | null {
  const drill = useDrillDown()
  const boxes = (resource.layout.factboxes ?? [])
    .map((box) => ({ box, target: drill.resolve(box.link, { row: record }) }))
    .filter((x) => x.target !== null && x.target.kind !== 'record')
  if (boxes.length === 0) return null
  const version = record.version
  return (
    <aside className={classes.pane}>
      {boxes.map(({ box, target }) => (
        <section key={box.name} className={classes.box}>
          <Text className={classes.title}>{box.label}</Text>
          {target!.kind === 'report' ? (
            <ReportBox target={target as ReportTarget} version={version} />
          ) : (
            <ListBox box={box} target={target as ListTarget} version={version} />
          )}
        </section>
      ))}
    </aside>
  )
}
