import { queryList } from '../api/query'
import type { MetaField, MetaResource } from '../api/types'
import { parseDate, parseDateTime } from '../platform/dateFormat'
import { todayInZone } from '../platform/timeZone'
import { toInput } from './values'

/**
 * Pasting cells from a spreadsheet into a document's lines: tab-separated text,
 * one line per row. Values are turned into what the inputs hold; anything that
 * can't be read is kept as typed, so the server reports it on the cell.
 */

/** Rows of cells from tab-separated text, with Excel's quoting ("a""b", line breaks inside quotes). */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        cell += ch
      }
    } else if (ch === '"' && cell === '') {
      quoted = true
    } else if (ch === '\t') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

/** Whether pasted text is cells (several values) rather than text for one input. */
export function isCells(text: string): boolean {
  return /[\t\n\r]/.test(text.replace(/[\r\n]+$/, ''))
}

/** The OS's decimal separator: what a spreadsheet copies numbers with. */
function decimalSeparator(): string {
  return (
    new Intl.NumberFormat(navigator.language).formatToParts(1.5).find((p) => p.type === 'decimal')
      ?.value ?? '.'
  )
}

/** "1 234,56 $", "(12.50)", "$1,234.56" as "1234.56"; null when it is not a number. */
export function pastedNumber(text: string): string | null {
  let s = text.trim()
  let negative = false
  if (/^\(.*\)$/.test(s)) {
    negative = true
    s = s.slice(1, -1)
  }
  s = s.replace(/[\s\u00a0\u202f$\u20ac\u00a3%]/g, '')
  if (s.startsWith('-')) {
    negative = !negative
    s = s.slice(1)
  }
  // Which mark is the decimal point: the last one when both appear; a single mark
  // not followed by exactly 3 digits ("65,50"); a repeated one groups thousands
  // ("1,234,567"). Only "1,234" is unclear: the OS's separator decides.
  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  let decimal = decimalSeparator()
  if (lastComma >= 0 && lastDot >= 0) {
    decimal = lastComma > lastDot ? ',' : '.'
  } else if (lastComma >= 0 || lastDot >= 0) {
    const mark = lastComma >= 0 ? ',' : '.'
    const count = s.split(mark).length - 1
    const after = s.length - s.lastIndexOf(mark) - 1
    if (count > 1) decimal = mark === ',' ? '.' : ','
    else if (after !== 3) decimal = mark
  }
  const grouping = decimal === ',' ? '.' : ','
  s = s.split(grouping).join('').replace(decimal, '.')
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return null
  return negative ? `-${s}` : s
}

function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()
}

/**
 * A pasted cell as the input's value, for every type but references (looked up
 * on the server, see lookupReferences). Unreadable text stays as typed.
 */
export function pastedValue(col: MetaField, text: string): unknown {
  const s = text.trim()
  if (s === '') return toInput(col, null)
  switch (col.type) {
    case 'integer':
    case 'decimal':
      return pastedNumber(s) ?? s
    case 'boolean': {
      const v = fold(s)
      if (['true', 'yes', 'oui', 'vrai', '1', 'x'].includes(v)) return true
      if (['false', 'no', 'non', 'faux', '0'].includes(v)) return false
      return null
    }
    case 'enum': {
      const v = fold(s)
      return col.values?.find((e) => fold(e.value) === v || fold(e.label) === v)?.value ?? s
    }
    case 'date':
      // In the user's date format (or YYYY-MM-DD), as a date field reads it.
      return parseDate(s, todayInZone()) ?? s
    case 'timestamp':
      return parseDateTime(s, todayInZone()) ?? s
    default:
      return s
  }
}

/** One reference to find: a target resource and the title pasted for it. */
export interface RefLookup {
  target: MetaResource
  title: string
}

/**
 * The id of each pasted title, by "resourceKey|title": one QUERY per distinct
 * title, on the target's title field (a product number). A title matching none
 * or several rows has no id.
 */
export async function lookupReferences(lookups: RefLookup[]): Promise<Map<string, number>> {
  const ids = new Map<string, number>()
  const distinct = new Map(lookups.map((l) => [`${l.target.key}|${l.title}`, l]))
  await Promise.all(
    [...distinct.entries()].map(async ([key, { target, title }]) => {
      try {
        const answer = await queryList(target, {
          where: { field: target.title, op: 'equals', value: title },
          page: { limit: 2 }
        })
        if (answer.data.length === 1) {
          const id = answer.data[0][target.idField]
          if (typeof id === 'number') ids.set(key, id)
        }
      } catch {
        // Not found is reported with the others; the server checks the rest on save.
      }
    })
  )
  return ids
}
