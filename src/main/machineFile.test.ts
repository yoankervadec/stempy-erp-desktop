import { describe, expect, it } from 'vitest'
import { deviceKeyOf, readMachine, serializeMachine, withDeviceKey } from './machineFile'

const ID = '0b6f1a52-7c1e-4d2a-9f3b-5e8c2a1d4f60'
const NEW = '11111111-2222-4333-8444-555555555555'
const newId = (): string => NEW

describe('readMachine', () => {
  it('starts a new machine with a new id and no server', () => {
    expect(readMachine(null, null, newId)).toEqual({
      machine: { version: 2, installId: NEW, serverUrl: null, deviceKeys: {} },
      changed: true,
      corrupt: false,
      migrated: false
    })
  })

  it('moves the address of server.json into machine.json once', () => {
    const r = readMachine(null, '{"url":"http://10.0.0.244:8080"}', newId)
    expect(r.machine).toEqual({
      version: 2,
      installId: NEW,
      serverUrl: 'http://10.0.0.244:8080',
      deviceKeys: {}
    })
    expect(r).toMatchObject({ changed: true, migrated: true })
  })

  it('drops an old server.json it cannot read, and still removes it', () => {
    const r = readMachine(null, 'not json', newId)
    expect(r.machine.serverUrl).toBeNull()
    expect(r.migrated).toBe(true)
  })

  it('reads a stored machine as it is, writing nothing', () => {
    const machine = {
      version: 2,
      installId: ID,
      serverUrl: 'https://lcs.example.com',
      deviceKeys: { 'https://lcs.example.com': { '2': 'Y2lwaGVy' } }
    }
    const r = readMachine(serializeMachine(machine), '{"url":"https://ignored.example.com"}', newId)
    expect(r.machine).toEqual(machine)
    expect(r).toMatchObject({ changed: false, migrated: false, corrupt: false })
  })

  it('keeps the keys of a newer version and its version number', () => {
    const json = JSON.stringify({
      version: 3,
      installId: ID,
      serverUrl: null,
      deviceKeys: {},
      printers: { a: 'x' }
    })
    const r = readMachine(json, null, newId)
    expect(r.machine).toEqual({
      version: 3,
      installId: ID,
      serverUrl: null,
      deviceKeys: {},
      printers: { a: 'x' }
    })
    expect(r.changed).toBe(false)
  })

  it('reads a version 1 file without loss, as version 2 with no keys', () => {
    const v1 = JSON.stringify({ version: 1, installId: ID, serverUrl: 'https://lcs.example.com' })
    const r = readMachine(v1, null, newId)
    expect(r.machine).toEqual({
      version: 2,
      installId: ID,
      serverUrl: 'https://lcs.example.com',
      deviceKeys: {}
    })
    expect(r.changed).toBe(true)
  })

  it('round-trips v1 to v2 and back through a version 1 reader, keys kept', () => {
    // A version 1 reader is this reader minus deviceKeys: it keeps keys it does not
    // know and a higher version as they are (the newer-version test above).
    const v2 = readMachine(
      JSON.stringify({ version: 1, installId: ID, serverUrl: 'https://lcs.example.com' }),
      null,
      newId
    ).machine
    const paired = {
      ...v2,
      deviceKeys: withDeviceKey(v2.deviceKeys, 'https://lcs.example.com', 2, 'Y2lwaGVy')
    }
    const { deviceKeys, ...v1View } = readMachine(serializeMachine(paired), null, newId).machine
    expect(v1View).toEqual({ version: 2, installId: ID, serverUrl: 'https://lcs.example.com' })
    expect(deviceKeys).toEqual({ 'https://lcs.example.com': { '2': 'Y2lwaGVy' } })
  })

  it('drops stored keys a hand edit made unreadable', () => {
    const r = readMachine(
      JSON.stringify({
        version: 2,
        installId: ID,
        serverUrl: null,
        deviceKeys: {
          'https://lcs.example.com': {
            '2': 'Y2lwaGVy',
            abc: 'Y2lwaGVy',
            '3': 'not base64!',
            '4': 7
          },
          'http://example.com': { '2': 'Y2lwaGVy' },
          'https://b.example.com': 'x'
        }
      }),
      null,
      newId
    )
    expect(r.machine.deviceKeys).toEqual({ 'https://lcs.example.com': { '2': 'Y2lwaGVy' } })
    expect(r.changed).toBe(true)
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
    expect(r.machine).toEqual({
      version: 2,
      installId: NEW,
      serverUrl: 'http://10.0.0.244:8080',
      deviceKeys: {}
    })
    expect(r).toMatchObject({ changed: true, corrupt: true, migrated: true })
  })
})

describe('device keys', () => {
  const A = 'https://a.example.com'
  const B = 'https://b.example.com'

  it('finds a key only for its server and company', () => {
    const keys = withDeviceKey(withDeviceKey({}, A, 2, 'a2'), B, 3, 'b3')
    expect(deviceKeyOf(keys, A, 2)).toBe('a2')
    expect(deviceKeyOf(keys, B, 3)).toBe('b3')
    expect(deviceKeyOf(keys, A, 3)).toBeUndefined()
    expect(deviceKeyOf(keys, B, 2)).toBeUndefined()
    expect(deviceKeyOf(keys, null, 2)).toBeUndefined()
    expect(deviceKeyOf(keys, A, null)).toBeUndefined()
    expect(deviceKeyOf(keys, 'https://c.example.com', 2)).toBeUndefined()
  })

  it('replaces a key, and removes a server once it has none', () => {
    let keys = withDeviceKey({}, A, 2, 'old')
    keys = withDeviceKey(keys, A, 2, 'new')
    expect(keys).toEqual({ [A]: { '2': 'new' } })
    expect(withDeviceKey(keys, A, 2, null)).toEqual({})
  })

  it('does not read inherited properties as keys', () => {
    expect(deviceKeyOf({}, 'constructor', 2)).toBeUndefined()
    expect(deviceKeyOf({ [A]: {} }, A, 2)).toBeUndefined()
  })
})
