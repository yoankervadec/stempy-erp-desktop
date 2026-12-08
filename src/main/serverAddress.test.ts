import { describe, expect, it } from 'vitest'
import { isLocalHost, resolveServerInput } from './serverAddress'

describe('resolveServerInput', () => {
  it('turns a company code into its server under the company domain', () => {
    expect(resolveServerInput('company-a')).toEqual({
      url: 'https://company-a.lesconstructionssapete.com',
      fromCode: true
    })
    expect(resolveServerInput('  LCS ')).toEqual({
      url: 'https://lcs.lesconstructionssapete.com',
      fromCode: true
    })
  })

  it('takes a full host name as an https address', () => {
    expect(resolveServerInput('company-a.lesconstructionssapete.com')).toEqual({
      url: 'https://company-a.lesconstructionssapete.com',
      fromCode: false
    })
    expect(resolveServerInput('https://erp.example.com/stempy/')).toEqual({
      url: 'https://erp.example.com/stempy',
      fromCode: false
    })
  })

  it('gives a local-network host http when no scheme is typed', () => {
    expect(resolveServerInput('10.0.0.244:8080')).toEqual({
      url: 'http://10.0.0.244:8080',
      fromCode: false
    })
    expect(resolveServerInput('localhost:8080')).toEqual({
      url: 'http://localhost:8080',
      fromCode: false
    })
    expect(resolveServerInput('localhost')).toEqual({ url: 'http://localhost', fromCode: false })
    expect(resolveServerInput('https://10.0.0.244:8443')).toEqual({
      url: 'https://10.0.0.244:8443',
      fromCode: false
    })
  })

  it('refuses http outside the local network', () => {
    expect(resolveServerInput('http://erp.example.com')).toEqual({ failure: 'insecure' })
    expect(resolveServerInput('http://8.8.8.8:8080')).toEqual({ failure: 'insecure' })
  })

  it('refuses what is not a server address', () => {
    for (const input of [
      '',
      '   ',
      '-bad-',
      'ftp://erp.example.com',
      'https://user:pw@erp.example.com',
      'https://erp.example.com/?x=1',
      'https://erp.example.com/#top',
      'a b',
      'x'.repeat(301)
    ]) {
      expect(resolveServerInput(input), input).toEqual({ failure: 'invalid' })
    }
  })
})

describe('isLocalHost', () => {
  it('knows loopback, private and link-local addresses', () => {
    for (const host of [
      'localhost',
      '127.0.0.1',
      '10.0.0.244',
      '192.168.1.5',
      '172.16.0.1',
      '172.31.255.1',
      '169.254.1.1',
      '[::1]',
      '[fd12::1]',
      '[fe80::1]',
      'office-server',
      'erp.local'
    ]) {
      expect(isLocalHost(host), host).toBe(true)
    }
  })

  it('treats everything else as the internet', () => {
    for (const host of ['8.8.8.8', '172.32.0.1', 'erp.example.com', '[2001:db8::1]']) {
      expect(isLocalHost(host), host).toBe(false)
    }
  })
})
