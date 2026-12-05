import { afterEach, describe, expect, it } from 'vitest'
import { formatInstant } from './format'
import {
  dayStartInstant,
  instantToWallInput,
  isTimeZone,
  setDisplayTimeZone,
  todayInZone,
  wallInputToInstant
} from './timeZone'

const TORONTO = 'America/Toronto'
const TOKYO = 'Asia/Tokyo'

afterEach(() => setDisplayTimeZone(undefined))

describe('wall time in a zone', () => {
  it('reads an instant as the wall clock of the zone', () => {
    expect(instantToWallInput('2026-12-05T15:04:05Z', TORONTO)).toBe('2026-12-05T10:04')
    expect(instantToWallInput('2026-07-01T15:00:00Z', TORONTO)).toBe('2026-07-01T11:00')
    expect(instantToWallInput('2026-12-05T15:04:05Z', TOKYO)).toBe('2026-12-06T00:04')
  })

  it('turns a wall time back into the instant', () => {
    expect(wallInputToInstant('2026-12-05T10:04', TORONTO)).toBe('2026-12-05T15:04:00Z')
    expect(wallInputToInstant('2026-07-01T11:00', TORONTO)).toBe('2026-07-01T15:00:00Z')
    expect(wallInputToInstant('2026-12-06 00:04', TOKYO)).toBe('2026-12-05T15:04:00Z')
  })

  it('refuses what is not a wall time', () => {
    expect(wallInputToInstant('2026-12-05', TORONTO)).toBeNull()
    expect(wallInputToInstant('2026-13-05T10:00', TORONTO)).toBeNull()
    expect(wallInputToInstant('2026-12-05T24:00', TORONTO)).toBeNull()
  })

  it('takes the earlier reading of a time the fall change repeats', () => {
    // 2026-11-01 01:30 happens twice in Toronto: first at -04:00.
    expect(wallInputToInstant('2026-11-01T01:30', TORONTO)).toBe('2026-11-01T05:30:00Z')
  })

  it('lands a time the spring change skips on a real instant', () => {
    // 2026-03-08 02:30 does not exist in Toronto.
    const at = wallInputToInstant('2026-03-08T02:30', TORONTO)!
    expect(['2026-03-08T06:30:00Z', '2026-03-08T07:30:00Z']).toContain(at)
  })
})

describe('days in a zone', () => {
  it('starts a day at the zone midnight', () => {
    expect(dayStartInstant('2026-12-05', TORONTO)).toBe('2026-12-05T05:00:00Z')
    expect(dayStartInstant('2026-07-01', TORONTO)).toBe('2026-07-01T04:00:00Z')
    expect(dayStartInstant('2026-12-05', 'UTC')).toBe('2026-12-05T00:00:00Z')
  })

  it("gives today's date in the zone, not in UTC", () => {
    const evening = new Date('2026-12-06T02:00:00Z')
    expect(todayInZone(evening, TORONTO)).toBe('2026-12-05')
    expect(todayInZone(evening, 'UTC')).toBe('2026-12-06')
  })
})

describe('the display zone', () => {
  it('formats instants in the zone set, and ignores an unknown one', () => {
    setDisplayTimeZone(TOKYO)
    expect(formatInstant('2026-12-05T15:04:05Z', 'en')).toContain('12:04')
    expect(instantToWallInput('2026-12-05T15:04:05Z')).toBe('2026-12-06T00:04')
    setDisplayTimeZone('Not/AZone')
    expect(isTimeZone('Not/AZone')).toBe(false)
    expect(formatInstant('2026-12-05T15:04:05Z', 'en')).not.toBe('')
  })
})
