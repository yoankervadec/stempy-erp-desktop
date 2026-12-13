import { createContext, useContext } from 'react'
import type { Language } from '../api/types'
import { locale } from './i18n'

/**
 * How the user sees and types dates (Display settings, kept with their
 * preferences). "language": as the language writes them ("13 déc. 2026",
 * "Dec 13, 2026"), typed in its numeric order. The others: numeric, the same
 * order shown and typed. The wire keeps YYYY-MM-DD whatever is picked.
 */
export const DATE_FORMATS = ['language', 'ymd', 'dmy', 'mdy'] as const
export type DateFormat = (typeof DATE_FORMATS)[number]
type Order = 'ymd' | 'dmy' | 'mdy'

export const isDateFormat = (v: unknown): v is DateFormat => DATE_FORMATS.includes(v as DateFormat)

let current: { format: DateFormat; language: Language } = { format: 'language', language: 'fr' }

/** Set once the preference is read (App's SignedIn), before any screen formats a date. */
export function setDateFormat(format: DateFormat, language: Language): void {
  current = { format, language }
}

export function dateFormat(): DateFormat {
  return current.format
}

/**
 * The format in effect, provided over the screens: a change draws them again
 * (useMeta and useLanguage read it, and every screen that formats calls one).
 */
export const DateFormatContext = createContext<DateFormat>('language')

export function useDateFormat(): DateFormat {
  return useContext(DateFormatContext)
}

/** The order of a numeric date: the format's own, or the language's (Intl's). */
function orderOf(format: DateFormat, language: Language): Order {
  if (format !== 'language') return format
  const parts = new Intl.DateTimeFormat(locale(language), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'UTC'
  })
    .formatToParts(new Date(Date.UTC(2026, 11, 13)))
    .map((p) => p.type)
    .filter((t) => t === 'year' || t === 'month' || t === 'day')
    .map((t) => t[0])
    .join('')
  return parts === 'dmy' || parts === 'mdy' ? parts : 'ymd'
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isIsoDate(s: string): boolean {
  return ISO_DATE.test(s)
}

/** "2026-12-13" in the numeric order, as the input shows it and as it is typed. */
export function numericDate(
  iso: string,
  format: DateFormat = current.format,
  language: Language = current.language
): string {
  const m = ISO_DATE.exec(iso)
  if (!m) return iso
  const [, y, mo, d] = m
  switch (orderOf(format, language)) {
    case 'dmy':
      return `${d}/${mo}/${y}`
    case 'mdy':
      return `${mo}/${d}/${y}`
    default:
      return `${y}-${mo}-${d}`
  }
}

/** A calendar date for reading: the language's words, or the numeric order picked. */
export function displayDate(
  iso: string,
  language: Language,
  format: DateFormat = current.format
): string {
  if (format !== 'language') return numericDate(iso, format, language)
  const d = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return iso
  return new Intl.DateTimeFormat(locale(language), { dateStyle: 'medium', timeZone: 'UTC' }).format(
    d
  )
}

/** Plain date arithmetic, in UTC so no time zone moves the day. */
function toUtc(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
function fromUtc(d: Date): string {
  return d.toISOString().slice(0, 10)
}
export function addDays(date: string, days: number): string {
  const d = toUtc(date)
  d.setUTCDate(d.getUTCDate() + days)
  return fromUtc(d)
}
export function addMonths(date: string, months: number): string {
  const d = toUtc(date)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return fromUtc(d)
}
/** The weekday, 0 Sunday to 6 Saturday. */
export function weekday(date: string): number {
  return toUtc(date).getUTCDay()
}
export function validDate(y: number, m: number, d: number): string | null {
  if (y < 1 || y > 9999) return null
  const date = new Date(Date.UTC(y, m - 1, d))
  date.setUTCFullYear(y)
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null
  }
  return fromUtc(date)
}

/** A typed year: two digits are this century's. */
function fullYear(s: string): number {
  return s.length === 2 ? 2000 + Number(s) : Number(s)
}

/**
 * One day from what was typed, as NAV reads a date field; null when it is not one.
 * - `t` (`today`, `auj`) and `t+3d`, `t-1w` / `s`, `t+2m`, `t-1y` / `a`;
 * - a full date: YYYY-MM-DD (always), or day, month and year in the order picked,
 *   separated by `/`, `-`, `.` or a space (a two-digit year is this century's);
 * - a day and month in the order picked (`24/12`; `12-24` with YYYY-MM-DD), this year;
 * - a day alone (`15`), this month.
 */
export function parseDate(
  text: string,
  today: string,
  format: DateFormat = current.format,
  language: Language = current.language
): string | null {
  const s = text.trim().toLowerCase()
  const relative = /^(t|today|auj)(?:\s*([+-])\s*(\d{1,4})\s*([djwsmya])?)?$/.exec(s)
  if (relative) {
    if (!relative[2]) return today
    const n = Number(relative[3]) * (relative[2] === '-' ? -1 : 1)
    const unit = relative[4] ?? 'd'
    return unit === 'w' || unit === 's'
      ? addDays(today, 7 * n)
      : unit === 'm'
        ? addMonths(today, n)
        : unit === 'y' || unit === 'a'
          ? addMonths(today, 12 * n)
          : addDays(today, n)
  }
  const order = orderOf(format, language)
  const sep = '[-/. ]'
  let m = new RegExp(`^(\\d{4})${sep}(\\d{1,2})${sep}(\\d{1,2})$`).exec(s)
  if (m) return validDate(Number(m[1]), Number(m[2]), Number(m[3]))
  m = new RegExp(`^(\\d{1,2})${sep}(\\d{1,2})${sep}(\\d{2}|\\d{4})$`).exec(s)
  if (m) {
    // Year last: only an order that puts it there reads it.
    if (order === 'ymd') return null
    const [a, b] = [Number(m[1]), Number(m[2])]
    const year = fullYear(m[3])
    return order === 'dmy' ? validDate(year, b, a) : validDate(year, a, b)
  }
  const year = Number(today.slice(0, 4))
  m = new RegExp(`^(\\d{1,2})${sep}(\\d{1,2})$`).exec(s)
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])]
    return order === 'dmy' ? validDate(year, b, a) : validDate(year, a, b)
  }
  m = /^(\d{1,2})$/.exec(s)
  if (m) return validDate(year, Number(today.slice(5, 7)), Number(m[1]))
  return null
}

/** A wall time typed after a date: "14:30", "9:05". */
const TIME = /^(\d{1,2})[:h](\d{2})$/

/**
 * A date and time typed as `<date> HH:mm` (the date as parseDate reads it; no
 * time is midnight), as the wall-time text `YYYY-MM-DDTHH:mm` the zone turns into
 * an instant (timeZone.ts). Null when it is not one.
 */
export function parseDateTime(
  text: string,
  today: string,
  format: DateFormat = current.format,
  language: Language = current.language
): string | null {
  const s = text.trim()
  const iso = /^(\d{4}-\d{1,2}-\d{1,2})T(\d{1,2}:\d{2})(?::\d{2})?$/.exec(s)
  const space = s.lastIndexOf(' ')
  const [datePart, timePart] = iso
    ? [iso[1], iso[2]]
    : space > 0 && TIME.test(s.slice(space + 1))
      ? [s.slice(0, space), s.slice(space + 1)]
      : [s, '0:00']
  const date = parseDate(datePart, today, format, language)
  const time = TIME.exec(timePart)
  if (!date || !time) return null
  const [h, min] = [Number(time[1]), Number(time[2])]
  if (h > 23 || min > 59) return null
  return `${date}T${String(h).padStart(2, '0')}:${time[2]}`
}

/** A wall-time text (`YYYY-MM-DDTHH:mm`) as the input shows it: `<date> HH:mm`. */
export function numericDateTime(wall: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(wall)
  return m ? `${numericDate(m[1])} ${m[2]}` : wall
}

/**
 * The day a week starts on in the language's region, 0 Sunday to 6 Saturday, as a
 * calendar lays it out (Canada: Sunday, in French and English). Monday when this
 * Chromium cannot say.
 */
export function firstDayOfWeek(
  language: Language = current.language
): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  const l = new Intl.Locale(locale(language)) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number }
    weekInfo?: { firstDay: number }
  }
  const first = (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 1
  return (first % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6
}
