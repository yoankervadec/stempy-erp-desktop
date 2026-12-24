import { spawn } from 'child_process'
import { mkdtempSync, readFileSync } from 'fs'
import { connect, createServer, type AddressInfo } from 'net'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { isPrintRequest, isStoreTill } from '../shared/bridge'
import {
  isQueueName,
  parseAddress,
  printJobOf,
  sendToPrinter,
  type PrinterIo
} from './receiptPrinter'

const JOB = Buffer.from([0x1b, 0x40, 0x48, 0xe9, 0x0a, 0x1d, 0x56, 0x41, 0x00])

describe('printJobOf', () => {
  it('decodes the job and names the queue', () => {
    const job = printJobOf({
      escpos: JOB.toString('base64'),
      printer: { queue: 'EPSON_TM_T88V', address: null }
    })
    expect(job?.bytes.equals(JOB)).toBe(true)
    expect(job?.printer).toEqual({ queue: 'EPSON_TM_T88V', address: null })
  })

  it('takes a null printer as none', () => {
    expect(printJobOf({ escpos: '', printer: null })?.printer).toBeNull()
  })

  it('has nothing to send without a slip nor a drawer to open', () => {
    expect(printJobOf({ escpos: null, printer: { queue: 'Q', address: null } })).toBeNull()
  })

  it('refuses an answer without a job, or naming both or neither', () => {
    expect(() => printJobOf({ printer: null })).toThrow()
    expect(() => printJobOf({ escpos: 'not base64!', printer: null })).toThrow()
    expect(() => printJobOf({ escpos: '', printer: { queue: 'Q', address: 'h:1' } })).toThrow()
    expect(() => printJobOf({ escpos: '', printer: {} })).toThrow()
  })
})

describe('names and addresses', () => {
  it("accepts the server's queue names, never an option or a path", () => {
    expect(isQueueName('EPSON_TM_T88V')).toBe(true)
    expect(isQueueName('Receipt@till-2')).toBe(true)
    expect(isQueueName('TM+T88.v5')).toBe(true)
    expect(isQueueName('Q'.repeat(127))).toBe(true)
    expect(isQueueName('Q'.repeat(128))).toBe(false)
    expect(isQueueName('a#b')).toBe(false)
    expect(isQueueName('-oraw')).toBe(false)
    expect(isQueueName('a b')).toBe(false)
    expect(isQueueName('a/b')).toBe(false)
    expect(isQueueName('')).toBe(false)
  })

  it('reads host:port, a bare host (9100) and [v6]:port', () => {
    expect(parseAddress('10.0.0.50:9100')).toEqual({ host: '10.0.0.50', port: 9100 })
    expect(parseAddress('printer.local')).toEqual({ host: 'printer.local', port: 9100 })
    expect(parseAddress('[fe80::1]:9101')).toEqual({ host: 'fe80::1', port: 9101 })
    expect(parseAddress('host:0')).toBeNull()
    expect(parseAddress('host:70000')).toBeNull()
    expect(parseAddress('a b:1')).toBeNull()
  })
})

/** Runs a small node script in lp's place, recording how lp was called. */
function fakeLp(
  script: string,
  calls: { cmd: string; args: string[]; shell: unknown }[]
): PrinterIo {
  return {
    spawn: ((cmd: string, args: string[], options: { shell?: unknown; stdio?: unknown }) => {
      calls.push({ cmd, args, shell: options.shell })
      return spawn(process.execPath, ['-e', script], { stdio: options.stdio as never })
    }) as never,
    connect: () => {
      throw new Error('not used')
    },
    platform: 'darwin',
    timeoutMs: 5000
  }
}

describe('sendToPrinter, a queue', () => {
  it('hands the bytes to lp -d <queue> -o raw without a shell', async () => {
    const out = join(mkdtempSync(join(tmpdir(), 'lp-')), 'job.bin')
    const calls: { cmd: string; args: string[]; shell: unknown }[] = []
    const io = fakeLp(
      `const c=[];process.stdin.on('data',d=>c.push(d));process.stdin.on('end',()=>{require('fs').writeFileSync(${JSON.stringify(out)},Buffer.concat(c))})`,
      calls
    )
    const outcome = await sendToPrinter({ queue: 'EPSON_TM_T88V', address: null }, JOB, io)
    expect(outcome).toEqual({ status: 'printed', via: 'queue', target: 'EPSON_TM_T88V' })
    expect(calls).toEqual([{ cmd: 'lp', args: ['-d', 'EPSON_TM_T88V', '-o', 'raw'], shell: false }])
    expect(readFileSync(out).equals(JOB)).toBe(true)
  })

  it("gives lp's stderr when it fails", async () => {
    const io = fakeLp(
      `process.stdin.resume();process.stdin.on('end',()=>{process.stderr.write('lp: The printer or class does not exist.');process.exit(1)})`,
      []
    )
    const outcome = await sendToPrinter({ queue: 'NOPE', address: null }, JOB, io)
    expect(outcome).toEqual({
      status: 'failed',
      target: 'NOPE',
      error: 'lp: The printer or class does not exist.'
    })
  })

  it('refuses a queue name that is not one, and Windows', async () => {
    const calls: { cmd: string; args: string[]; shell: unknown }[] = []
    const io = fakeLp('', calls)
    expect((await sendToPrinter({ queue: '-x', address: null }, JOB, io)).status).toBe('failed')
    const win = { ...io, platform: 'win32' as const }
    expect((await sendToPrinter({ queue: 'Q', address: null }, JOB, win)).status).toBe('failed')
    expect(calls).toEqual([])
  })
})

describe('sendToPrinter, an address', () => {
  const servers: { close: () => void }[] = []
  afterEach(() => servers.splice(0).forEach((s) => s.close()))

  const io: PrinterIo = {
    spawn: (() => {
      throw new Error('not used')
    }) as never,
    connect: (port, host) => connect({ port, host }),
    platform: 'darwin',
    timeoutMs: 5000
  }

  it('writes the bytes to host:port and closes', async () => {
    const received = new Promise<Buffer>((resolve) => {
      const server = createServer((socket) => {
        const chunks: Buffer[] = []
        socket.on('data', (d) => chunks.push(d))
        socket.on('end', () => resolve(Buffer.concat(chunks)))
      })
      servers.push(server)
      server.listen(0, '127.0.0.1')
    })
    await new Promise((r) => setTimeout(r, 20))
    const { port } = (servers[0] as unknown as { address(): AddressInfo }).address()
    const outcome = await sendToPrinter({ queue: null, address: `127.0.0.1:${port}` }, JOB, io)
    expect(outcome).toEqual({ status: 'printed', via: 'address', target: `127.0.0.1:${port}` })
    expect((await received).equals(JOB)).toBe(true)
  })

  it('says why when nothing answers', async () => {
    const server = createServer()
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    const { port } = server.address() as AddressInfo
    server.close()
    const outcome = await sendToPrinter({ queue: null, address: `127.0.0.1:${port}` }, JOB, io)
    expect(outcome).toMatchObject({ status: 'failed', error: 'ECONNREFUSED' })
  })
})

describe('isPrintRequest', () => {
  it('lets only the print routes print, each with its own token', () => {
    const test = { method: 'POST', path: '/devices/workstations/current/test-print' } as const
    expect(isPrintRequest(test)).toBe(true)
    expect(isPrintRequest({ ...test, pos: true })).toBe(false)
    expect(isPrintRequest({ ...test, method: 'GET' })).toBe(false)
    const receipt = { method: 'POST', path: '/pos/carts/42/receipts', pos: true } as const
    expect(isPrintRequest(receipt)).toBe(true)
    expect(isPrintRequest({ ...receipt, pos: false })).toBe(false)
    expect(isPrintRequest({ ...receipt, path: '/pos/carts/42/receipts/x' })).toBe(false)
    expect(isPrintRequest({ ...receipt, path: '/masterdata/products' })).toBe(false)
    const kick = { method: 'POST', path: '/pos/drawer/close/kick', pos: true } as const
    expect(isPrintRequest(kick)).toBe(true)
    expect(isPrintRequest({ ...kick, pos: undefined })).toBe(false)
    expect(isPrintRequest({ ...kick, method: 'GET' })).toBe(false)
    const report = { method: 'GET', path: '/pos/drawer/x-report', pos: true } as const
    expect(isPrintRequest(report)).toBe(true)
    expect(isPrintRequest({ ...report, method: 'POST' })).toBe(false)
    expect(isPrintRequest({ ...report, path: '/pos/drawer/movements' })).toBe(false)
  })
})

describe('isStoreTill', () => {
  const company = { id: 2, code: 'LCS', description: null }
  const store = { companyId: 2, companies: [{ ...company, storeAccount: { siteId: 10 } }] }
  const at = { id: 7, code: 'POS-01', siteId: 10, isEnabled: true }
  it('is a store account on an enabled workstation of its store', () => {
    expect(isStoreTill(store, at)).toBe(true)
    expect(isStoreTill(store, { ...at, siteId: 11 })).toBe(false)
    expect(isStoreTill(store, { ...at, isEnabled: false })).toBe(false)
    expect(isStoreTill(store, null)).toBe(false)
    expect(isStoreTill({ companyId: 2, companies: [company] }, at)).toBe(false)
  })
})
