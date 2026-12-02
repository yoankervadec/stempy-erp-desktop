import { mkdtempSync, readFileSync, rmSync, existsSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  LOG_FILE,
  MAX_BYTES,
  MAX_MESSAGE,
  OLD_LOG_FILE,
  formatLine,
  log,
  logRequest,
  openLog,
  recentFailures,
  recentLines,
  resetLogForTests
} from './log'

let dir: string

beforeEach(() => {
  resetLogForTests()
  dir = mkdtempSync(join(tmpdir(), 'stempy-log-'))
})

afterEach(() => {
  resetLogForTests()
  rmSync(dir, { recursive: true, force: true })
})

describe('formatLine', () => {
  it('writes time, level, scope and message on one line', () => {
    const line = formatLine(new Date('2026-12-01T10:00:00Z'), 'warn', 'http', 'GET /x 404')
    expect(line).toBe('2026-12-01T10:00:00.000Z WARN  [http] GET /x 404\n')
  })

  it('indents the lines of a stack and cuts a very long message', () => {
    expect(formatLine(new Date(0), 'error', 'main', 'a\nb')).toContain('a\n    b\n')
    const long = formatLine(new Date(0), 'info', 'x', 'y'.repeat(MAX_MESSAGE + 10))
    expect(long).toContain(`${'y'.repeat(MAX_MESSAGE)}...`)
  })
})

describe('log file', () => {
  it('appends to main.log once opened', () => {
    openLog(dir)
    log('info', 'app', 'started')
    log('error', 'main', 'boom')
    const text = readFileSync(join(dir, LOG_FILE), 'utf8')
    expect(text).toMatch(/INFO {2}\[app\] started\n.*ERROR \[main\] boom\n$/)
  })

  it('keeps lines in memory before the file is opened', () => {
    log('info', 'app', 'early')
    expect(recentLines()).toHaveLength(1)
    expect(existsSync(join(dir, LOG_FILE))).toBe(false)
  })

  it('rotates to main.old.log past the size limit, keeping two files', () => {
    openLog(dir)
    const chunk = 'x'.repeat(MAX_MESSAGE - 100)
    const lines = Math.ceil(MAX_BYTES / chunk.length) + 2
    for (let i = 0; i < lines; i++) log('info', 'fill', `${i} ${chunk}`)
    const current = readFileSync(join(dir, LOG_FILE), 'utf8')
    const old = readFileSync(join(dir, OLD_LOG_FILE), 'utf8')
    expect(Buffer.byteLength(old)).toBeLessThanOrEqual(MAX_BYTES)
    expect(current).toContain(`[fill] ${lines - 1} `)
    expect(old).toContain('[fill] 0 ')
  })
})

describe('logRequest', () => {
  it('keeps failures, not successes', () => {
    logRequest('GET', '/meta', 200, 12, 'r1')
    logRequest('PATCH', '/sales/customers/4', 409, 30, 'r2', 'VERSION_CONFLICT')
    logRequest('GET', '/meta', 0, 30000, 'r3', 'timed out')
    expect(recentFailures().map((f) => [f.requestId, f.status, f.code])).toEqual([
      ['r2', 409, 'VERSION_CONFLICT'],
      ['r3', 0, 'timed out']
    ])
    const lines = recentLines().join('')
    expect(lines).toContain('INFO  [http] GET /meta 200 12ms r1\n')
    expect(lines).toContain('WARN  [http] PATCH /sales/customers/4 409 30ms r2 VERSION_CONFLICT')
    expect(lines).toContain('ERROR [http] GET /meta unreachable 30000ms r3 timed out')
  })

  it('keeps only the last 20 failures', () => {
    for (let i = 0; i < 25; i++) logRequest('GET', '/x', 500, 1, `r${i}`)
    const failures = recentFailures()
    expect(failures).toHaveLength(20)
    expect(failures[0].requestId).toBe('r5')
  })
})
