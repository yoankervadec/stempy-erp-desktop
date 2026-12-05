import { describe, expect, it } from 'vitest'
import type { FieldTypeName, MetaScreen, ScreenField } from '../api/types'
import type { Schedule } from '../api/screenTypes'
import { createBody, isShown, patchBody, screenFields, toForm, valueLabel } from './screenForm'
import { previewBody, timing, withJobDefaults } from './scheduler/scheduleForm'

/** A schedule field as /meta describes it (writable on create and update unless said). */
function sf(name: string, type: FieldTypeName, more: Partial<ScreenField> = {}): ScreenField {
  return {
    name,
    label: name,
    type,
    required: false,
    writable: { create: true, update: true },
    ...more
  }
}

const types = [
  { value: 'CRON', label: 'At set times (cron)' },
  { value: 'INTERVAL', label: 'At a fixed interval' }
]

const screen: MetaScreen = {
  key: 'schedule',
  label: 'Scheduled jobs',
  module: 'system.scheduling',
  path: '/scheduler',
  can: { manage: true },
  texts: {},
  values: { scheduleType: types },
  fields: {
    schedule: [
      sf('name', 'string', { required: true }),
      sf('description', 'string'),
      sf('jobKey', 'enum'),
      sf('scope', 'enum', { writable: { create: true, update: false } }),
      sf('scheduleType', 'enum', { values: types }),
      sf('cronExpression', 'string', {
        visibleWhen: { field: 'scheduleType', values: ['CRON'] }
      }),
      sf('interval', 'string', { visibleWhen: { field: 'scheduleType', values: ['INTERVAL'] } }),
      sf('timeZone', 'string'),
      sf('parameters', 'json'),
      sf('isEnabled', 'boolean'),
      sf('maxRetries', 'integer'),
      sf('nextRunAt', 'timestamp', { writable: { create: false, update: false } })
    ]
  }
}

const stored: Schedule = {
  id: 4,
  version: 3,
  scope: 'SYSTEM',
  jobKey: 'audit.prune',
  jobRegistered: true,
  name: 'Prune audit log',
  description: null,
  scheduleType: 'CRON',
  cronExpression: '0 4 * * *',
  interval: null,
  timeZone: 'America/Toronto',
  parameters: { retention: 'P10Y' },
  isEnabled: true,
  startAt: null,
  endAt: null,
  misfirePolicy: 'FIRE_ONCE',
  misfireThresholdSeconds: 300,
  timeoutSeconds: null,
  maxRetries: 0,
  retryBackoffSeconds: 60,
  nextRunAt: '2026-12-06T09:00:00Z',
  lastRunAt: null,
  lastStatus: null,
  lastFailed: false,
  retryAttempt: 0,
  runningOn: null,
  createdAt: '2026-11-24T23:51:31Z',
  createdBy: 2,
  updatedAt: '2026-11-24T23:51:31Z',
  updatedBy: 2,
  _meta: { can: { update: true }, locked: [] }
}

const fields = screenFields(screen, 'schedule')

describe('screen fields', () => {
  it("are the screen's group, by name; an unknown group is empty", () => {
    expect(fields.cronExpression.type).toBe('string')
    expect(Object.keys(screenFields(screen, 'other'))).toEqual([])
    expect(Object.keys(screenFields({ ...screen, fields: undefined }, 'schedule'))).toEqual([])
  })

  it('show a field only while its visibleWhen holds', () => {
    expect(isShown(fields.cronExpression, { scheduleType: 'CRON' })).toBe(true)
    expect(isShown(fields.cronExpression, { scheduleType: 'INTERVAL' })).toBe(false)
    expect(isShown(fields.name, {})).toBe(true)
  })

  it('label a code, or show it as is', () => {
    expect(valueLabel(types, 'CRON')).toBe('At set times (cron)')
    expect(valueLabel(types, 'OTHER')).toBe('OTHER')
    expect(valueLabel(undefined, null)).toBe('')
  })

  it("read a schedule's timing from the field that shows for it", () => {
    expect(timing(fields, stored)).toBe('0 4 * * *')
    expect(
      timing(fields, {
        ...stored,
        scheduleType: 'INTERVAL',
        interval: 'PT15M',
        cronExpression: null
      })
    ).toBe('PT15M')
  })
})

describe('patchBody', () => {
  it('is null while nothing changed', () => {
    expect(patchBody(fields, stored, toForm(fields, stored))).toBeNull()
  })

  it('sends the version and the changed fields, numbers as numbers', () => {
    const values = { ...toForm(fields, stored), maxRetries: '2', description: 'Nightly' }
    expect(patchBody(fields, stored, values)).toEqual({
      version: 3,
      maxRetries: 2,
      description: 'Nightly'
    })
  })

  it('leaves the hidden expression out on a switch: the server clears it', () => {
    const values = { ...toForm(fields, stored), scheduleType: 'INTERVAL', interval: 'PT15M' }
    expect(patchBody(fields, stored, values)).toEqual({
      version: 3,
      scheduleType: 'INTERVAL',
      interval: 'PT15M'
    })
  })

  it('compares parameters as JSON, not as typed', () => {
    const values = { ...toForm(fields, stored), parameters: '{"retention":"P10Y"}' }
    expect(patchBody(fields, stored, values)).toBeNull()
  })

  it('never sends what is not writable on update, or locked by the row', () => {
    const values = { ...toForm(fields, stored), scope: 'COMPANY', maxRetries: '5' }
    expect(patchBody(fields, stored, values)).toEqual({ version: 3, maxRetries: 5 })
    const locked = { ...stored, _meta: { can: { update: true }, locked: ['maxRetries'] } }
    expect(patchBody(fields, locked, values)).toBeNull()
  })
})

describe('createBody', () => {
  it('leaves empty and hidden fields to the server, and sends the enabled box as shown', () => {
    const values = {
      ...toForm(fields, null),
      name: 'Every hour',
      jobKey: 'audit.prune',
      scheduleType: 'INTERVAL',
      interval: 'PT1H',
      cronExpression: '0 4 * * *',
      nextRunAt: '2026-12-06T04:00'
    }
    expect(createBody(fields, values)).toEqual({
      name: 'Every hour',
      jobKey: 'audit.prune',
      scheduleType: 'INTERVAL',
      interval: 'PT1H',
      isEnabled: false
    })
  })
})

describe('previewBody', () => {
  it('is null without a type and its expression', () => {
    expect(previewBody(fields, toForm(fields, null), 5)).toBeNull()
    expect(previewBody(fields, { ...toForm(fields, null), scheduleType: 'CRON' }, 5)).toBeNull()
  })

  it('sends the timing shown only', () => {
    const values = { ...toForm(fields, stored), interval: 'PT1H' }
    expect(previewBody(fields, values, 5)).toEqual({
      scheduleType: 'CRON',
      cronExpression: '0 4 * * *',
      timeZone: 'America/Toronto',
      count: 5
    })
  })
})

describe('withJobDefaults', () => {
  const job = {
    key: 'audit.prune',
    description: '',
    scope: 'SYSTEM',
    permission: null,
    timeoutSeconds: 1800,
    defaultSchedule: {
      name: 'Prune audit log',
      type: 'CRON' as const,
      expression: '0 4 * * *',
      timeZone: 'America/Toronto'
    }
  }

  it("fills a new schedule's empty timing and name from the job type", () => {
    expect(withJobDefaults(toForm(fields, null), job)).toMatchObject({
      name: 'Prune audit log',
      scheduleType: 'CRON',
      cronExpression: '0 4 * * *',
      timeZone: 'America/Toronto'
    })
  })

  it('keeps what was typed', () => {
    const typed = { ...toForm(fields, null), name: 'Mine', scheduleType: 'INTERVAL' }
    expect(withJobDefaults(typed, job)).toMatchObject({ name: 'Mine', cronExpression: '' })
  })
})
