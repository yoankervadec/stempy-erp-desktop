import { Button, Group, Stack, Text, UnstyledButton } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import { useNavigate } from '@tanstack/react-router'
import { useMemo, useRef, useState } from 'react'
import { ApiError, callJson } from '../api/client'
import type { MetaParam, MetaReport, ReportColumn, ReportFigure, Row } from '../api/types'
import { FieldInput } from '../fields/FieldInput'
import { lookupWhere, withParam } from '../fields/paramLookup'
import { copyCellOf } from '../grid/clipboard'
import { DataGrid, type GridHandle } from '../grid/DataGrid'
import { gridCommands } from '../grid/gridCommands'
import { alignOf, formatValue, type Formattable } from '../platform/format'
import { REPORT_FORM_ONLY, valueAt as at, type LinkTarget } from '../platform/drillDown'
import { useWorkDate } from '../platform/me'
import { reportPageId } from '../platform/menu'
import { useDrillDown } from '../platform/useDrillDown'
import { useLanguage } from '../platform/meta'
import { usePreference } from '../platform/preferences'
import { useSessionInfo } from '../platform/session'
import { useExport } from '../platform/useExport'
import { useText } from '../platform/useText'
import { toInput, toWire } from '../record/values'
import { ErrorAlert } from '../shell/ErrorAlert'
import { Page } from '../shell/Page'
import { PresetsBar, type PresetsControl } from './PresetsBar'
import {
  EMPTY_PRESETS,
  isReportPresets,
  newPresetId,
  presetsKey,
  readPresets,
  samePreset,
  type ReportPreset
} from './presets'
import classes from './ReportScreen.module.css'

/**
 * The preset last picked on each report, for this window's life: a run remounts
 * the screen, and two presets may hold the same values.
 */
const pickedPresets = new Map<string, string | null>()

/** The parameters as the URL and the server carry them: text by name. */
export type ReportQuery = Record<string, string>

const NO_ROWS: Row[] = []
/** Indentation per chart level. */
const LEVEL_INDENT = 16

/**
 * A report's money is in the currency code its answer names at `currencyField`
 * (from the answer's root, the same for every row). Without one: plain numbers.
 */
function currencyIn(
  answer: unknown,
  c: ReportColumn | ReportFigure
): Pick<Formattable, 'currency'> {
  if (c.format !== 'money' || !c.currencyField) return {}
  const code = at(answer, c.currencyField)
  return typeof code === 'string' ? { currency: code } : {}
}

function isReportQuery(value: unknown): value is ReportQuery {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((v) => typeof v === 'string')
  )
}

/**
 * A parameter's form value from its text in the URL (or a preset). Absent: empty,
 * or the work date for a parameter the server marks "default": "workDate".
 */
function fromQuery(p: MetaParam, text: string | undefined, workDate?: string): unknown {
  if (text === undefined) return toInput(p, p.default === 'workDate' ? (workDate ?? null) : null)
  if (p.type === 'boolean') return text === 'true'
  return toInput(p, text)
}

/** The parameters the form holds, as text; empty ones are left out. */
function toQuery(params: MetaParam[], values: Record<string, unknown>): ReportQuery {
  const query: ReportQuery = {}
  for (const p of params) {
    const wire = toWire(p, values[p.name])
    if (wire !== null && wire !== undefined) query[p.name] = String(wire)
  }
  return query
}

function sameQuery(a: ReportQuery, b: ReportQuery): boolean {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
}

/**
 * One report of /meta.reports: its parameters as a form (a request page), then
 * what GET {path}?params answers: figures above, the rows in the grid (indented
 * by `level`, bold where `emphasis`), and the totals under them. The server
 * computes everything; this formats and lays it out.
 *
 * What was run is in the URL ("?from=...&to=..."), so a copied link, back and
 * forward reopen a run. The last parameters used are kept per report and fill the
 * form when it opens empty; the report does not run until asked.
 */
export function ReportScreen({
  report,
  search
}: {
  report: MetaReport
  /** The route's query string: the parameters of the run shown, if any. */
  search: ReportQuery
}): React.JSX.Element {
  const t = useText()
  const language = useLanguage()
  const navigate = useNavigate()
  const [remembered, setRemembered] = usePreference<ReportQuery>(
    `report.${report.key}`,
    {},
    isReportQuery
  )

  // The run shown: this report's parameters from the URL (other keys are ignored).
  const asked = useMemo(() => {
    const q: ReportQuery = {}
    for (const p of report.params) if (search[p.name] !== undefined) q[p.name] = search[p.name]
    return q
  }, [report, search])
  // Run with every parameter left empty: nothing in the URL says so.
  const [ranEmpty, setRanEmpty] = useState(false)
  // A link that left a required parameter empty fills the form without running it.
  const formOnly = search[REPORT_FORM_ONLY] !== undefined
  const ran = report.params.length === 0 || (Object.keys(asked).length > 0 && !formOnly) || ranEmpty

  // The form starts from the run shown, else from the last one used; a parameter the
  // server marks "default": "workDate" starts at the work date then, not at its last value.
  const workDate = useWorkDate()
  const [values, setValues] = useState<Record<string, unknown>>(() => {
    if (Object.keys(asked).length > 0) {
      return Object.fromEntries(report.params.map((p) => [p.name, fromQuery(p, asked[p.name])]))
    }
    return Object.fromEntries(
      report.params.map((p) => [
        p.name,
        p.default === 'workDate' ? toInput(p, workDate) : fromQuery(p, remembered[p.name])
      ])
    )
  })

  // Saved parameter sets, per company (a parameter may name the company's own data).
  const { companyId } = useSessionInfo()
  const [storedPresets, setStoredPresets] = usePreference(
    presetsKey(report.key, companyId ?? 0),
    EMPTY_PRESETS,
    isReportPresets
  )
  const presets = useMemo(() => readPresets(report, storedPresets), [report, storedPresets])
  // A run remounts this screen (ReportPage keys it by its parameters): the preset
  // the form holds is picked again from its values.
  const [activePresetId, setActive] = useState<string | null>(() => {
    const form = toQuery(report.params, values)
    const picked = presets.find((p) => p.id === pickedPresets.get(report.key))
    if (picked && samePreset(picked, form)) return picked.id
    return presets.find((p) => samePreset(p, form))?.id ?? null
  })
  const setActivePresetId = (id: string | null): void => {
    pickedPresets.set(report.key, id)
    setActive(id)
  }
  const activePreset = presets.find((p) => p.id === activePresetId)
  const formQuery = toQuery(report.params, values)
  // The last one deleted: the preference goes too.
  const writePresets = (next: ReportPreset[]): void =>
    setStoredPresets(next.length > 0 ? { presets: next } : undefined)
  const presetsControl: PresetsControl = {
    presets,
    activeId: activePreset?.id ?? null,
    modified: !!activePreset && !samePreset(activePreset, formQuery),
    select: (id) => {
      const preset = presets.find((p) => p.id === id)
      setActivePresetId(preset?.id ?? null)
      if (preset) {
        setValues(
          Object.fromEntries(
            report.params.map((p) => [p.name, fromQuery(p, preset.params[p.name], workDate)])
          )
        )
      }
    },
    saveAs: (name) => {
      const preset: ReportPreset = { id: newPresetId(), name, params: formQuery }
      setActivePresetId(preset.id)
      writePresets([...presets, preset])
    },
    save: () => {
      if (!activePreset) return
      writePresets(presets.map((p) => (p.id === activePreset.id ? { ...p, params: formQuery } : p)))
    },
    rename: (name) => {
      if (!activePreset) return
      writePresets(presets.map((p) => (p.id === activePreset.id ? { ...p, name } : p)))
    },
    remove: () => {
      if (!activePreset) return
      setActivePresetId(null)
      writePresets(presets.filter((p) => p.id !== activePreset.id))
    }
  }

  const answer = useQuery({
    queryKey: ['report', report.key, asked],
    queryFn: () =>
      callJson<Record<string, unknown>>({ method: 'GET', path: report.path, query: asked }),
    enabled: ran
  })

  const run = (): void => {
    const next = toQuery(report.params, values)
    setRemembered(next)
    if (sameQuery(next, asked)) {
      if (ran) void answer.refetch()
      else setRanEmpty(true)
      return
    }
    void navigate({
      to: '/reports/$reportKey',
      params: { reportKey: report.key },
      search: next
    })
  }

  // Field errors go on their inputs; the rest stays in the alert.
  const error = answer.error
  const problems = error instanceof ApiError ? (error.problem.errors ?? []) : []
  const known = new Set(report.params.map((p) => p.name))
  const fieldErrors = Object.fromEntries(
    problems.filter((x) => known.has(x.field)).map((x) => [x.field, x.message])
  )
  const otherProblems =
    error != null && Object.keys(fieldErrors).length < Math.max(1, problems.length)

  const data = answer.data
  const rows = useMemo(() => {
    const r = data && report.rows ? at(data, report.rows) : undefined
    return Array.isArray(r) ? (r as Row[]) : NO_ROWS
  }, [data, report.rows])
  const totals = data && report.totals ? at(data, report.totals) : undefined

  // Drill-downs: filled from the clicked row and the run's parameters.
  const drill = useDrillDown()
  const rowTarget = (row: Row): LinkTarget | null =>
    drill.resolve(report.drillDown, { row, params: asked })
  /** A plain click opens; with Shift, in a window of its own. Ctrl / Cmd select. */
  const openClick = (target: LinkTarget, e: React.MouseEvent): void => {
    if (e.ctrlKey || e.metaKey) return
    e.stopPropagation()
    drill.open(target, { newWindow: e.shiftKey })
  }

  const columns = useMemo<ColumnDef<Row>[]>(() => {
    const hasTotals = totals != null && (report.columns ?? []).some((c) => c.total)
    return (report.columns ?? []).map((c, index) => {
      const f: Formattable = {
        name: c.path,
        type: c.type,
        scale: c.scale,
        format: c.format,
        values: c.values,
        ...currencyIn(data, c)
      }
      const indented = index === 0 && !!report.level
      const footer =
        hasTotals && c.total
          ? formatValue(f, at(totals, c.total), undefined, language)
          : hasTotals && index === 0
            ? t('total')
            : undefined
      return {
        id: c.path,
        accessorFn: (row) => at(row, c.path),
        header: c.label,
        enableSorting: false,
        meta: {
          align: alignOf(c.type),
          label: c.label,
          copy: (row: Row) => copyCellOf(f, at(row, c.path), row, language)
        },
        cell: ({ row }) => {
          const text = formatValue(f, at(row.original, c.path), row.original, language)
          // The cell's own link; the first column opens the row's when the report has one.
          const target =
            c.drillDown && text !== '' && !(index === 0 && report.drillDown)
              ? drill.resolve(c.drillDown, { row: row.original, params: asked })
              : null
          const shown = target ? (
            <span className={classes.drill} onClick={(e) => openClick(target, e)}>
              {text}
            </span>
          ) : (
            text
          )
          if (!indented) return shown
          const level = Number(at(row.original, report.level!)) || 0
          return <span style={{ paddingInlineStart: level * LEVEL_INDENT }}>{shown}</span>
        },
        ...(footer !== undefined ? { footer } : {})
      }
    })
    // openClick and drill change with every render; what they read is in the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, data, totals, language, t, asked, drill.resolve])

  // TanStack Table returns a mutable instance the React Compiler can't memoize; it
  // re-renders correctly without memoization, so the compiler skipping this is fine.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows,
    columns,
    getRowId: (_, index) => String(index),
    getCoreRowModel: getCoreRowModel(),
    // The server lays out a report: no resize handles (the columns share the width).
    enableColumnResizing: false
  })

  const grid = useRef<GridHandle>(null)
  const [selectedCount, setSelectedCount] = useState(0)
  const emphasis = report.emphasis

  // The run shown, as a file: the same parameters, made by the server.
  const exporter = useExport(
    report.export ?? [],
    async (format) => ({
      method: 'GET',
      path: `${report.path}/export`,
      query: { ...asked, format }
    }),
    !ran
  )

  return (
    <Page
      title={report.label}
      favourite={reportPageId(report.key)}
      actions={[
        [{ key: 'run', label: t('runReport'), hotkey: 'mod+enter', onClick: run }],
        [
          {
            key: 'refresh',
            label: t('refresh'),
            hotkey: 'f5',
            disabled: !ran,
            loading: answer.isFetching,
            onClick: () => void answer.refetch()
          }
        ],
        exporter.actions
      ]}
      commands={report.rows ? gridCommands(t, grid, selectedCount, rows.length) : []}
    >
      <Stack gap="sm">
        {report.params.length > 0 && (
          <form
            className={classes.params}
            onSubmit={(e) => {
              e.preventDefault()
              run()
            }}
          >
            <PresetsBar control={presetsControl} />
            <Group gap="sm" align="flex-start" wrap="wrap">
              {report.params.map((p, i) => (
                <div
                  key={p.name}
                  className={p.type === 'boolean' ? classes.check : classes.param}
                  // The page opens on its first parameter.
                  data-page-focus={i === 0 || undefined}
                >
                  <FieldInput
                    field={p}
                    value={values[p.name]}
                    error={fieldErrors[p.name]}
                    lookupWhere={p.lookup && lookupWhere(p.lookup, report.params, values)}
                    onChange={(v) => setValues((old) => withParam(report.params, old, p.name, v))}
                  />
                </div>
              ))}
              <Button type="submit" variant="default" className={classes.run}>
                {t('runReport')}
              </Button>
            </Group>
          </form>
        )}

        {otherProblems && <ErrorAlert error={error} onRetry={() => answer.refetch()} />}
        {exporter.error != null && (
          <ErrorAlert
            error={exporter.error}
            onRetry={exporter.retry}
            onClose={exporter.clear}
            alternative={exporter.fallback}
          />
        )}

        {!ran && (
          <Text size="sm" c="dimmed">
            {t('reportNotRun')}
          </Text>
        )}

        {data && report.figures.length > 0 && (
          <Group gap="xs" wrap="wrap">
            {report.figures.map((f) => {
              const text = formatValue(
                { name: f.path, type: f.type, format: f.format, ...currencyIn(data, f) },
                at(data, f.path),
                undefined,
                language
              )
              // A figure's link is filled from the whole answer.
              const target = drill.resolve(f.drillDown, { row: data, params: asked })
              return (
                <div key={f.path} className={classes.figure}>
                  <Text size="xs" c="dimmed">
                    {f.label}
                  </Text>
                  <Text fw={600} className={classes.figureValue}>
                    {target ? (
                      <UnstyledButton
                        className={classes.drill}
                        onClick={(e) => drill.open(target, { newWindow: e.shiftKey })}
                      >
                        {text}
                      </UnstyledButton>
                    ) : (
                      text
                    )}
                  </Text>
                </div>
              )
            })}
          </Group>
        )}

        {ran && report.rows && (data || answer.isFetching) && (
          <DataGrid
            table={table}
            loading={answer.isFetching}
            emptyText={t('noRows')}
            rowEmphasis={emphasis ? (r) => at(r.original, emphasis) === true : undefined}
            onRowOpen={
              report.drillDown
                ? (r) => {
                    const target = rowTarget(r.original)
                    if (target) drill.open(target)
                  }
                : undefined
            }
            canOpenRow={report.drillDown ? (r) => rowTarget(r.original) !== null : undefined}
            handle={grid}
            onSelectionChange={setSelectedCount}
          />
        )}
      </Stack>
    </Page>
  )
}
