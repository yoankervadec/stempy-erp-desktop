import type { Language, Row } from '../api/types'
import { formatValue, type Formattable } from '../platform/format'

/**
 * One cell as copied. `text` is what the screen shows; `plain` is what a
 * spreadsheet reads best from tab-separated text (numbers without grouping or
 * currency, ISO dates); `number` is the exact value of a numeric cell, for
 * Excel's `x:num` in the HTML.
 */
export interface CopyCell {
  text: string
  plain?: string
  number?: string
}

export interface CopyColumn {
  label: string
  align: 'left' | 'right'
}

export interface CopyTable {
  columns: CopyColumn[]
  rows: CopyCell[][]
}

/**
 * The decimal separator a spreadsheet expects: the OS's, which Excel and Numbers
 * follow, not the app's language. Chromium's navigator.language is the OS locale.
 */
function plainNumber(value: string, scale: number | undefined): string {
  return new Intl.NumberFormat(navigator.language, {
    useGrouping: false,
    minimumFractionDigits: scale ?? 0,
    maximumFractionDigits: scale ?? 20
  }).format(value as Intl.StringNumericLiteral)
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** An instant as local "YYYY-MM-DD HH:mm", which spreadsheets read as a date and time. */
function plainInstant(value: string): string {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}`
  )
}

const NUMERIC = /^-?\d+(\.\d+)?$/

/** A field's value as copied: shown as on screen, read back exactly by a spreadsheet. */
export function copyCellOf(
  f: Formattable,
  value: unknown,
  row: Row | undefined,
  language: Language,
  parent?: Row
): CopyCell {
  const text = formatValue(f, value, row, language, parent)
  if (value === null || value === undefined || value === '') return { text }
  const raw = String(value)
  switch (f.type) {
    case 'decimal':
    case 'integer':
      return NUMERIC.test(raw)
        ? {
            text,
            plain: plainNumber(raw, f.type === 'integer' ? 0 : f.scale),
            number: raw
          }
        : { text }
    case 'date':
      return { text, plain: raw }
    case 'timestamp':
      return { text, plain: plainInstant(raw) }
    default:
      return { text }
  }
}

/** Excel's rule for a tab-separated cell: quoted when it holds a tab, a line break or a quote. */
function tsvCell(s: string): string {
  return /[\t\r\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toTsv(table: CopyTable): string {
  const lines = [
    table.columns.map((c) => tsvCell(c.label)),
    ...table.rows.map((r) => r.map((c) => tsvCell(c.plain ?? c.text)))
  ]
  return lines.map((l) => l.join('\t')).join('\n')
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// Inline styles only: mail clients drop <style> blocks. Light colors, for a white page.
const TABLE_STYLE =
  "border-collapse:collapse;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;"
const CELL_STYLE = 'border:1px solid #c4c9ce;padding:3px 8px;white-space:nowrap;'
const HEAD_STYLE = `${CELL_STYLE}background-color:#e9ecef;font-weight:600;`

/**
 * A plain bordered table that pastes as a real table into Mail, Outlook, Word or
 * Teams. Numeric cells carry `x:num` with their exact value, so Excel keeps a
 * number while the others show the formatted text.
 */
export function toHtml(table: CopyTable): string {
  const align = (c: CopyColumn): string => `text-align:${c.align};`
  const head = table.columns
    .map((c) => `<th style="${HEAD_STYLE}${align(c)}">${escapeHtml(c.label)}</th>`)
    .join('')
  const body = table.rows
    .map(
      (r) =>
        '<tr>' +
        r
          .map((cell, i) => {
            const col = table.columns[i]
            const num = cell.number ? ` x:num="${cell.number}"` : ''
            return `<td style="${CELL_STYLE}${align(col)}"${num}>${escapeHtml(cell.text)}</td>`
          })
          .join('') +
        '</tr>'
    )
    .join('')
  return `<table style="${TABLE_STYLE}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`
}

/** Rows with their header row, as a table (HTML) and as tab-separated text. */
export function copyTable(table: CopyTable): Promise<void> {
  return window.stempy.clipboard.write({ text: toTsv(table), html: toHtml(table) })
}

/** One cell: its shown text for documents, its plain value for spreadsheets. */
export function copyOneCell(cell: CopyCell): Promise<void> {
  return window.stempy.clipboard.write({
    text: cell.plain ?? cell.text,
    html: escapeHtml(cell.text)
  })
}
