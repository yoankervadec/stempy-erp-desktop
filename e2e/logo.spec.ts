import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { deflateSync } from 'node:zlib'
import { goTo, grid, launch, needsServer } from './app'

/**
 * Writes to the server: runs only with STEMPY_E2E_WRITE=1. It gives the first
 * company a logo and removes it again, so it ends with none (two history
 * entries more). Run it only on a company without a logo.
 */
needsServer()
test.skip(process.env.STEMPY_E2E_WRITE !== '1', 'set STEMPY_E2E_WRITE=1 to run tests that write')

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launch())
})
test.afterAll(async () => {
  await app?.close()
})

/** A small valid PNG: a green square, size x size. */
function png(size: number): Buffer {
  const crc = (buf: Buffer): number => {
    let c = ~0
    for (const b of buf) {
      c ^= b
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
    }
    return ~c >>> 0
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(data.length, 0)
    head.write(type, 4, 'ascii')
    const sum = Buffer.alloc(4)
    sum.writeUInt32BE(crc(Buffer.concat([head.subarray(4), data])), 0)
    return Buffer.concat([head, data, sum])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, Buffer.from([37, 90, 60]))])
  const raw = Buffer.concat(Array.from({ length: size }, () => row))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

test("a company's logo is uploaded, shown and removed", async () => {
  await goTo(page, 'Company settings')
  await grid(page).locator('tbody tr').first().locator('td').first().locator('span').click()
  await page.getByRole('tab', { name: 'Logo' }).click()
  await expect(page.getByText('No logo')).toBeVisible()

  // Not an image the server takes: refused here, with the tab's own hint.
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choose an image' }).click()
  await (await chooser).setFiles({ name: 'logo.gif', mimeType: 'image/gif', buffer: png(4) })
  await expect(page.getByText('PNG or JPEG, at most 500 KB', { exact: false })).toBeVisible()

  const again = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choose an image' }).click()
  await (await again).setFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png(40) })
  await expect(page.getByRole('img', { name: 'Logo' })).toBeVisible()

  await page.getByRole('button', { name: 'Remove the logo' }).click()
  await page
    .getByRole('dialog', { name: 'Remove the logo' })
    .getByRole('button', { name: 'Remove the logo' })
    .click()
  await expect(page.getByText('No logo')).toBeVisible()
  await page.keyboard.press('Escape')
})
