import { describe, expect, it } from 'vitest'
import {
  accountTokenOf,
  posTokenOf,
  readSessionFile,
  serializeSessionFile,
  withAccountToken,
  withPosToken
} from './sessionFile'

const A = 'https://a.example.com'
const B = 'https://b.example.com'

describe('session.json', () => {
  it('starts empty without a file, or with one it cannot read', () => {
    const empty = { version: 1, servers: {} }
    expect(readSessionFile(null)).toEqual(empty)
    expect(readSessionFile('{oops')).toEqual(empty)
    expect(readSessionFile('[1]')).toEqual(empty)
  })

  it('round-trips a kept token, per server', () => {
    let file = readSessionFile(null)
    file = withAccountToken(file, A, 'Y2lwaGVyQQ==')
    file = withAccountToken(file, B, 'Y2lwaGVyQg==')
    const read = readSessionFile(serializeSessionFile(file))
    expect(accountTokenOf(read, A)).toBe('Y2lwaGVyQQ==')
    expect(accountTokenOf(read, B)).toBe('Y2lwaGVyQg==')
    expect(accountTokenOf(read, 'https://c.example.com')).toBeUndefined()
    expect(accountTokenOf(read, null)).toBeUndefined()
  })

  it("drops one server's token and the entry once it holds nothing", () => {
    const file = withAccountToken(withAccountToken(readSessionFile(null), A, 'eA=='), B, 'eQ==')
    const dropped = withAccountToken(file, A, null)
    expect(dropped.servers).toEqual({ [B]: { account: 'eQ==' } })
    expect(withAccountToken(dropped, B, null).servers).toEqual({})
  })

  it('keeps what a later version adds, in an entry and at the top', () => {
    const json = JSON.stringify({
      version: 2,
      other: true,
      servers: { [A]: { account: 'eA==', drawer: { id: 3 } } }
    })
    const file = readSessionFile(json)
    expect(file).toEqual({
      version: 2,
      other: true,
      servers: { [A]: { account: 'eA==', drawer: { id: 3 } } }
    })
    // Dropping the account token leaves the rest of the entry.
    expect(withAccountToken(file, A, null).servers).toEqual({ [A]: { drawer: { id: 3 } } })
  })

  it('keeps a POS token beside the account token, and reads it back', () => {
    let file = withAccountToken(readSessionFile(null), A, 'eA==')
    file = withPosToken(file, A, { token: 'cA==', companyId: 2 })
    const read = readSessionFile(serializeSessionFile(file))
    expect(posTokenOf(read, A)).toEqual({ token: 'cA==', companyId: 2 })
    expect(posTokenOf(read, B)).toBeUndefined()
    expect(withPosToken(read, A, null).servers).toEqual({ [A]: { account: 'eA==' } })
  })

  it('never keeps a POS token without the account token', () => {
    const empty = readSessionFile(null)
    expect(withPosToken(empty, A, { token: 'cA==', companyId: 2 })).toBe(empty)
    const read = readSessionFile(
      JSON.stringify({ version: 1, servers: { [A]: { pos: { token: 'cA==', companyId: 2 } } } })
    )
    expect(posTokenOf(read, A)).toBeUndefined()
  })

  it('drops the POS token with the account token, or when another account token is kept', () => {
    const file = withPosToken(withAccountToken(readSessionFile(null), A, 'eA=='), A, {
      token: 'cA==',
      companyId: 2
    })
    expect(withAccountToken(file, A, null).servers).toEqual({})
    expect(withAccountToken(file, A, 'eQ==').servers).toEqual({ [A]: { account: 'eQ==' } })
  })

  it('leaves out a POS token a hand edit made unreadable', () => {
    for (const pos of ['cA==', { token: 'no!' }, { token: 'cA==', companyId: '2' }]) {
      const read = readSessionFile(
        JSON.stringify({ version: 1, servers: { [A]: { account: 'eA==', pos } } })
      )
      expect(read.servers).toEqual({ [A]: { account: 'eA==' } })
    }
  })

  it('leaves out a token a hand edit made unreadable', () => {
    const file = readSessionFile(
      JSON.stringify({ version: 1, servers: { [A]: { account: 'not base64!' }, [B]: 'x' } })
    )
    expect(accountTokenOf(file, A)).toBeUndefined()
    expect(file.servers).toEqual({ [A]: {} })
  })

  it('does not read inherited properties as servers', () => {
    expect(accountTokenOf(readSessionFile(null), 'constructor')).toBeUndefined()
  })
})
