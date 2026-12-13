import type { EnumValue, FieldFormat, FieldTypeName, Language, Row } from '../api/types'
import { locale, text } from './i18n'
import { dateFormat, displayDate, numericDateTime } from './dateFormat'
import { displayTimeZone, instantToWallInput } from './timeZone'

/** What formatting needs to know about a value: a field, a column, a report column. */
export interface Formattable {
  name?: string
  type: FieldTypeName
  values?: EnumValue[]
  scale?: number
  format?: FieldFormat
  /** A field's: the path of a currency id on the row (see currencyOf). */
  currencyField?: string
  /**
   * The currency code itself ("CAD"), when the caller already knows it: a report
   * reads it once from its answer. Wins over currencyField.
   */
  currency?: string
}

const CURRENCY_CODE = /^[A-Z]{3}$/

/**
 * A money value's currency code, when the row names it: the currency field's
 * reference title ("CAD"). A dotted path ("invoice.currencyId") is the parent's
 * field: a document line is in its header's currency. Otherwise the amount is
 * shown as a plain number.
 */
function currencyOf(
  f: Formattable,
  row: Row | undefined,
  parent: Row | undefined
): string | undefined {
  if (f.currency !== undefined) return CURRENCY_CODE.test(f.currency) ? f.currency : undefined
  if (!f.currencyField) return undefined
  const dot = f.currencyField.indexOf('.')
  const owner = dot < 0 ? row : parent
  const name = dot < 0 ? f.currencyField : f.currencyField.slice(dot + 1)
  const title = owner?._refs?.[name]?.title
  return title && CURRENCY_CODE.test(title) ? title : undefined
}

/**
 * Decimals stay strings: Intl formats a numeric string exactly (no float
 * rounding), so the value is never turned into a JS number.
 */
function formatDecimal(
  value: unknown,
  f: Formattable,
  row: Row | undefined,
  parent: Row | undefined,
  language: Language
): string {
  const digits = f.scale ?? 2
  const s = String(value)
  // At least the field's scale, and never fewer than the value's own significant
  // decimals: a stored "9.975000" under a scale of 2 is 9.975, not 9.98.
  const fractions = {
    minimumFractionDigits: digits,
    maximumFractionDigits: Math.min(20, Math.max(digits, significantDecimals(s)))
  }
  if (f.format === 'percent') {
    // 5.25 means 5.25 %.
    return new Intl.NumberFormat(locale(language), {
      ...fractions,
      style: 'unit',
      unit: 'percent'
    }).format(s as Intl.StringNumericLiteral)
  }
  const currency = f.format === 'money' ? currencyOf(f, row, parent) : undefined
  return new Intl.NumberFormat(locale(language), {
    ...fractions,
    ...(currency ? { style: 'currency', currency } : {})
  }).format(s as Intl.StringNumericLiteral)
}

/** The decimals of a decimal string up to its last non-zero one: "9.975000" has 3. */
function significantDecimals(s: string): number {
  const m = /\.(\d*?)0*$/.exec(s)
  return m ? m[1].length : 0
}

/**
 * "2027-04-01" as a calendar date, in the user's date format (dateFormat.ts):
 * never through a Date in local time, so no time zone shifts it.
 */
export function formatDate(value: string, language: Language): string {
  return displayDate(value, language)
}

/** An instant, in the user's time zone (GET /auth/me's, not the machine's) and date format. */
export function formatInstant(value: string, language: Language): string {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  if (dateFormat() !== 'language') return numericDateTime(instantToWallInput(value))
  return new Intl.DateTimeFormat(locale(language), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: displayTimeZone()
  }).format(d)
}

/**
 * One value as text, for a cell or a label. `row` supplies `_refs` (references,
 * currencies); `parent` is the document header, for a line's "invoice.currencyId".
 */
export function formatValue(
  f: Formattable,
  value: unknown,
  row: Row | undefined,
  language: Language,
  parent?: Row
): string {
  if (value === null || value === undefined || value === '') return ''
  switch (f.type) {
    case 'decimal':
      return formatDecimal(value, f, row, parent, language)
    case 'integer':
      return typeof value === 'number'
        ? new Intl.NumberFormat(locale(language)).format(value)
        : String(value)
    case 'boolean':
      return text(language, value ? 'yes' : 'no')
    case 'date':
      return formatDate(String(value), language)
    case 'timestamp':
      return formatInstant(String(value), language)
    case 'enum':
      return f.values?.find((v) => v.value === value)?.label ?? String(value)
    case 'reference': {
      const ref = f.name ? row?._refs?.[f.name] : undefined
      return ref?.title ?? String(value)
    }
    case 'json':
      return typeof value === 'string' ? value : JSON.stringify(value, null, 2)
    case 'map':
      // "key: label" per line, the label from the field's values.
      return typeof value === 'object'
        ? Object.entries(value as Record<string, unknown>)
            .map(([k, v]) => `${k}: ${f.values?.find((e) => e.value === v)?.label ?? String(v)}`)
            .join('\n')
        : String(value)
    default:
      return String(value)
  }
}

/** Numbers line up on the right. */
export function alignOf(type: FieldTypeName): 'left' | 'right' {
  return type === 'integer' || type === 'decimal' ? 'right' : 'left'
}

/** A server count (QUERY {path}/count): "10 000+" when there are more than it counts. */
export function formatCount(c: { count: number; more: boolean }, language: Language): string {
  const n = new Intl.NumberFormat(locale(language)).format(c.count)
  return c.more ? `${n}+` : n
}
