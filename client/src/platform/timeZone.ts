/**
 * The zone the user sees moments in: GET /auth/me `timeZone` (the user's own,
 * else the company's), not the machine's. The API's instants stay UTC; this
 * module turns them into wall time in that zone and back.
 *
 * Set once /auth/me is in (App's SignedIn), before any screen renders. Unset
 * (tests, the sign-in form): the machine's zone.
 */
let zone: string | undefined

export function setDisplayTimeZone(timeZone: string | undefined): void {
  zone = timeZone && isTimeZone(timeZone) ? timeZone : undefined
}

/** The zone in effect, for Intl's `timeZone` option (undefined: the machine's). */
export function displayTimeZone(): string | undefined {
  return zone
}

/** Whether this Chromium knows the IANA zone. */
export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone })
    return true
  } catch {
    return false
  }
}

/** The IANA regions this Chromium knows, for a picker. */
export function timeZones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone')
  } catch {
    return []
  }
}

export interface WallTime {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

const partsFormats = new Map<string, Intl.DateTimeFormat>()

function partsFormat(timeZone: string | undefined): Intl.DateTimeFormat {
  const key = timeZone ?? ''
  let f = partsFormats.get(key)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric'
    })
    partsFormats.set(key, f)
  }
  return f
}

/** What the clock on the wall says at `at`, in the zone. */
export function wallTime(at: Date, timeZone = zone): WallTime & { second: number } {
  const n: Record<string, number> = {}
  for (const p of partsFormat(timeZone).formatToParts(at)) {
    if (p.type !== 'literal') n[p.type] = Number(p.value)
  }
  return {
    year: n.year,
    month: n.month,
    day: n.day,
    hour: n.hour,
    minute: n.minute,
    second: n.second
  }
}

/** How far the zone is ahead of UTC at `at`, in milliseconds. */
function offsetAt(at: number, timeZone: string | undefined): number {
  const w = wallTime(new Date(at), timeZone)
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second)
  return asUtc - Math.floor(at / 1000) * 1000
}

/**
 * The instant a wall time in the zone names. One a clock change skips or
 * repeats takes the earlier of its two readings.
 */
export function instantOf(w: WallTime, timeZone = zone): Date {
  const guess = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute)
  const first = guess - offsetAt(guess, timeZone)
  const second = guess - offsetAt(first, timeZone)
  return new Date(Math.min(first, second))
}

/** An instant as the server takes it: whole seconds, Z. */
export function toWireInstant(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Today's date in the zone, YYYY-MM-DD. */
export function todayInZone(now = new Date(), timeZone = zone): string {
  const w = wallTime(now, timeZone)
  return `${w.year}-${pad(w.month)}-${pad(w.day)}`
}

/** Midnight at the start of a day in the zone, as the server's instant. */
export function dayStartInstant(date: string, timeZone = zone): string {
  const [year, month, day] = date.split('-').map(Number)
  return toWireInstant(instantOf({ year, month, day, hour: 0, minute: 0 }, timeZone))
}

/** An instant as wall time in the zone, for <input type="datetime-local">. */
export function instantToWallInput(iso: string, timeZone = zone): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const w = wallTime(d, timeZone)
  return `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}`
}

/** "2026-12-05T14:30" as wall time in the zone, as the server's instant; null: not one. */
export function wallInputToInstant(text: string, timeZone = zone): string | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{2})(?::\d{2})?$/.exec(text.trim())
  if (!m) return null
  const [year, month, day, hour, minute] = m.slice(1).map(Number)
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null
  return toWireInstant(instantOf({ year, month, day, hour, minute }, timeZone))
}
