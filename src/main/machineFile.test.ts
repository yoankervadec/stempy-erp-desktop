import { describe, expect, it } from 'vitest'
import { readMachine, serializeMachine } from './machineFile'

const ID = '0b6f1a52-7c1e-4d2a-9f3b-5e8c2a1d4f60'
const NEW = '11111111-2222-4333-8444-555555555555'
const newId = (): string => NEW

describe('readMachine', () => {
  it('starts a new machine with a new id and no server', () => {
    expect(readMachine(null, null, newId)).toEqual({
      machine: { version: 1, installId: NEW, serverUrl: null },
      changed: true,
      corrupt: false,
      migrated: false
    })
  })

  it('moves the address of server.json into machine.json once', () => {
    const r = readMachine(null, '{"url":"http://10.0.0.244:8080"}', newId)
    expect(r.machine).toEqual({ version: 1, installId: NEW, serverUrl: 'http://10.0.0.244:8080' })
    expect(r).toMatchObject({ changed: true, migrated: true })
  })

  it('drops an old server.json it cannot read, and still removes it', () => {
    const r = readMachine(null, 'not json', newId)
    expect(r.machine.serverUrl).toBeNull()
    expect(r.migrated).toBe(true)
  })

  it('reads a stored machine as it is, writing nothing', () => {
    const json = serializeMachine({
      version: 1,
      installId: ID,
      serverUrl: 'https://lcs.example.com'
    })
    const r = readMachine(json, '{"url":"https://ignored.example.com"}', newId)
    expect(r.machine).toEqual({ version: 1, installId: ID, serverUrl: 'https://lcs.example.com' })
    expect(r).toMatchObject({ changed: false, migrated: false, corrupt: false })
  })

  it('keeps the keys of a newer version and its version number', () => {
    const json = JSON.stringify({
      version: 2,
      installId: ID,
      serverUrl: null,
      deviceKeys: { a: 'x' }
    })
    const r = readMachine(json, null, newId)
    expect(r.machine).toEqual({
      version: 2,
      installId: ID,
      serverUrl: null,
      deviceKeys: { a: 'x' }
    })
    expect(r.changed).toBe(false)
  })

  it('gives a missing or malformed install id a new one', () => {
    expect(readMachine('{"version":1,"serverUrl":null}', null, newId).machine.installId).toBe(NEW)
    const r = readMachine('{"version":1,"installId":"abc","serverUrl":null}', null, newId)
    expect(r.machine.installId).toBe(NEW)
    expect(r.changed).toBe(true)
  })

  it('checks a stored address again: one a user could not type is dropped', () => {
    const r = readMachine(
      JSON.stringify({ version: 1, installId: ID, serverUrl: 'http://example.com' }),
      null,
      newId
    )
    expect(r.machine.serverUrl).toBeNull()
    expect(r.changed).toBe(true)
  })

  it('sets an unreadable machine.json aside and falls back to server.json', () => {
    const r = readMachine('{oops', '{"url":"http://10.0.0.244:8080"}', newId)
    expect(r.machine).toEqual({ version: 1, installId: NEW, serverUrl: 'http://10.0.0.244:8080' })
    expect(r).toMatchObject({ changed: true, corrupt: true, migrated: true })
  })
})
