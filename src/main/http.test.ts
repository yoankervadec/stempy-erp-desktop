import { describe, expect, it, vi } from 'vitest'

// http.ts reads the chosen server and the log, which need Electron: stand-ins here.
vi.mock('./server', () => ({ serverUrl: () => 'https://lcs.example.com' }))
vi.mock('./log', () => ({ logRequest: () => {} }))

const { headersFor } = await import('./http')

describe('headersFor', () => {
  const request = { method: 'GET' as const, path: '/x' }

  it('sends the device key with its company', () => {
    const h = headersFor(request, { token: 't', companyId: 2, deviceKey: 'k' }, 'r', 'a')
    expect(h['X-Device-Key']).toBe('k')
    expect(h['X-Company-Id']).toBe('2')
  })

  it('never sends a device key without a company', () => {
    const h = headersFor(request, { token: 't', companyId: null, deviceKey: 'k' }, 'r', 'a')
    expect(h['X-Device-Key']).toBeUndefined()
  })

  it('sends none when the company has no key', () => {
    expect(headersFor(request, { token: 't', companyId: 2 }, 'r', 'a')['X-Device-Key']).toBe(
      undefined
    )
  })

  it('does not let the renderer set it', () => {
    const asked = {
      ...request,
      headers: { 'X-Device-Key': 'forged' } as unknown as Record<string, string>
    }
    expect(headersFor(asked, { token: 't', companyId: 2 }, 'r', 'a')['X-Device-Key']).toBe(
      undefined
    )
  })
})
