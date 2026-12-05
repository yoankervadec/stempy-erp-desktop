import { describe, expect, it } from 'vitest'
import type { MetaScreen, Schedule } from '../../api/types'
import {
  createBody,
  parametersWire,
  patchBody,
  previewBody,
  scheduleFields,
  toForm,
  valueLabel,
  withJobDefaults
} from './scheduleForm'

const screen: MetaScreen = {
  key: 'schedule',
  label: 'Scheduled jobs',
  module: 'system.scheduling',
  path: '/scheduler',
  can: { manage: true },
  texts: { name: 'Name', cronExpression: 'Cron expression' },
  values: {
    scheduleType: [
      { value: 'CRON', label: 'At set times (cron)' },
      { value: 'INTERVAL', label: 'At a fixed interval' }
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
  nextRunAt: null,
  lastRunAt: null,
  lastStatus: null,
  retryAttempt: 0,
  runningOn: null,
  createdAt: '2026-11-24T23:51:31Z',
  createdBy: 2,
  updatedAt: '2026-11-24T23:51:31Z',
  updatedBy: 2
}

const fields = scheduleFields(screen)

describe('schedule fields', () => {
  it('takes labels and values from the screen, the API name when it has none', () => {
    expect(fields.name.label).toBe('Name')
    expect(fields.scheduleType.values).toHaveLength(2)
    expect(fields.maxRetries.label).toBe('maxRetries')
    expect(fields.scope.writable.update).toBe(false)
  })

  it('labels a code, or shows it as is', () => {
    expect(valueLabel(screen.values.scheduleType, 'CRON')).toBe('At set times (cron)')
    expect(valueLabel(screen.values.scheduleType, 'OTHER')).toBe('OTHER')
    expect(valueLabel(undefined, null)).toBe('')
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

  it('clears the cron expression when switching to an interval', () => {
    const values = { ...toForm(fields, stored), scheduleType: 'INTERVAL', interval: 'PT15M' }
    expect(patchBody(fields, stored, values)).toEqual({
      version: 3,
      scheduleType: 'INTERVAL',
      interval: 'PT15M',
      cronExpression: null
    })
  })

  it('compares parameters as JSON, not as typed', () => {
    const values = { ...toForm(fields, stored), parameters: '{"retention":"P10Y"}' }
    expect(patchBody(fields, stored, values)).toBeNull()
  })

  it('never sends the scope', () => {
    const values = { ...toForm(fields, stored), scope: 'COMPANY' }
    expect(patchBody(fields, stored, values)).toBeNull()
  })
})

describe('createBody', () => {
  it('leaves empty fields to the server, and sends the enabled box as shown', () => {
    const values = {
      ...toForm(fields, null),
      name: 'Every hour',
      jobKey: 'audit.prune',
      scheduleType: 'INTERVAL',
      interval: 'PT1H',
      cronExpression: '0 4 * * *'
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

describe('parameters', () => {
  it('reads JSON, empty as null, and says when it is not JSON', () => {
    expect(parametersWire(' {"a": 1} ')).toEqual({ ok: true, value: { a: 1 } })
    expect(parametersWire('')).toEqual({ ok: true, value: null })
    expect(parametersWire('{a')).toEqual({ ok: false })
  })
})

describe('previewBody', () => {
  it('is null without a type and its expression', () => {
    expect(previewBody(fields, toForm(fields, null), 5)).toBeNull()
  })

  it('sends the timing only', () => {
    expect(previewBody(fields, toForm(fields, stored), 5)).toEqual({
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
    const filled = withJobDefaults(toForm(fields, null), job)
    expect(filled).toMatchObject({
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
