import { afterEach, describe, expect, it } from 'vitest'
import { dateBounds } from '../list/filterExpression'
import {
  displayDate,
  firstDayOfWeek,
  numericDate,
  numericDateTime,
  parseDate,
  parseDateTime,
  setDateFormat
} from './dateFormat'
import { formatDate } from './format'

const today = '2026-12-03'

afterEach(() => setDateFormat('language', 'fr'))

describe('displayDate', () => {
  it('writes the date as the language does by default', () => {
    expect(displayDate('2026-12-13', 'en', 'language')).toBe('Dec 13, 2026')
    expect(displayDate('2026-12-13', 'fr', 'language')).toMatch(/^13 déc\. 2026$/)
  })

  it('writes the numeric order picked', () => {
    expect(displayDate('2026-12-13', 'en', 'ymd')).toBe('2026-12-13')
    expect(displayDate('2026-12-13', 'fr', 'dmy')).toBe('13/12/2026')
    expect(displayDate('2026-12-13', 'en', 'mdy')).toBe('12/13/2026')
  })

  it('is what formatDate shows, once picked', () => {
    setDateFormat('dmy', 'en')
    expect(formatDate('2027-04-01', 'en')).toBe('01/04/2027')
  })

  it('leaves what is not a date as it is', () => {
    expect(numericDate('soon', 'dmy', 'en')).toBe('soon')
  })
})

describe('numericDate', () => {
  it("types the language's order by default (YYYY-MM-DD in Canada)", () => {
    expect(numericDate('2026-12-13', 'language', 'fr')).toBe('2026-12-13')
    expect(numericDate('2026-12-13', 'language', 'en')).toBe('2026-12-13')
  })

  it('shows a wall time with its date', () => {
    setDateFormat('mdy', 'en')
    expect(numericDateTime('2026-12-13T09:05')).toBe('12/13/2026 09:05')
  })
})

describe('parseDate', () => {
  it('reads the date words as a filter does', () => {
    expect(parseDate('t', today)).toBe(today)
    expect(parseDate('T+3d', today)).toBe('2026-12-06')
    expect(parseDate('t-1w', today)).toBe('2026-11-26')
    expect(parseDate('auj+1m', today)).toBe('2027-01-03')
  })

  it('reads YYYY-MM-DD whatever the order', () => {
    for (const f of ['language', 'ymd', 'dmy', 'mdy'] as const) {
      expect(parseDate('2026-1-5', today, f, 'en'), f).toBe('2026-01-05')
    }
  })

  it('reads day, month and year in the order picked', () => {
    expect(parseDate('13/12/2026', today, 'dmy', 'fr')).toBe('2026-12-13')
    expect(parseDate('13.12.26', today, 'dmy', 'fr')).toBe('2026-12-13')
    expect(parseDate('12/13/2026', today, 'mdy', 'en')).toBe('2026-12-13')
    expect(parseDate('12-13-2026', today, 'mdy', 'en')).toBe('2026-12-13')
    expect(parseDate('13/12/2026', today, 'mdy', 'en')).toBeNull()
    // Year first: the year never comes last.
    expect(parseDate('13/12/2026', today, 'ymd', 'en')).toBeNull()
  })

  it('reads a day and month in the order picked, this year', () => {
    expect(parseDate('24/12', today, 'dmy', 'fr')).toBe('2026-12-24')
    expect(parseDate('12/24', today, 'mdy', 'en')).toBe('2026-12-24')
    expect(parseDate('12-24', today, 'language', 'en')).toBe('2026-12-24')
  })

  it('reads a day alone in this month', () => {
    expect(parseDate('15', today, 'dmy', 'fr')).toBe('2026-12-15')
  })

  it('refuses what is not a date', () => {
    for (const bad of ['31/02/2026', '32', '2026-02-30', 'x', '1/2/3/4']) {
      expect(parseDate(bad, today, 'dmy', 'fr'), bad).toBeNull()
    }
  })
})

describe('parseDateTime', () => {
  it('reads a date in the order picked and a time, as wall time', () => {
    expect(parseDateTime('13/12/2026 14:30', today, 'dmy', 'fr')).toBe('2026-12-13T14:30')
    expect(parseDateTime('t 9h05', today, 'dmy', 'fr')).toBe('2026-12-03T09:05')
    expect(parseDateTime('2026-12-05T14:30', today, 'mdy', 'en')).toBe('2026-12-05T14:30')
  })

  it('takes midnight without a time', () => {
    expect(parseDateTime('12/13/2026', today, 'mdy', 'en')).toBe('2026-12-13T00:00')
  })

  it('refuses a time out of range', () => {
    expect(parseDateTime('13/12/2026 24:00', today, 'dmy', 'fr')).toBeNull()
  })
})

describe('dateBounds with a date format', () => {
  it('reads a typed filter in the order picked', () => {
    setDateFormat('dmy', 'fr')
    expect(dateBounds('24/12', today)).toEqual(['2026-12-24', '2026-12-24'])
    expect(dateBounds('01/02/2026', today)).toEqual(['2026-02-01', '2026-02-01'])
    // The spans stay.
    expect(dateBounds('2026-02', today)).toEqual(['2026-02-01', '2026-02-28'])
  })
})

describe('firstDayOfWeek', () => {
  it('starts the week on Sunday in Canada, in French and English', () => {
    expect(firstDayOfWeek('fr')).toBe(0)
    expect(firstDayOfWeek('en')).toBe(0)
  })
})
