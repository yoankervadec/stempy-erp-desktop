/*
 * Makes the app's icons from resources/icon.svg (run it after changing the
 * SVG: npm run icons). Electron renders the SVG on a canvas, which keeps its
 * transparent corners (QuickLook paints them white).
 *
 * - build/icon.icns (macOS): on Apple's icon grid, the shape 824 of 1024 px
 *   wide with a 100 px margin, so it sits in the Dock like other apps.
 * - build/icon.ico (Windows) and build/icon.png (1024 px, Linux packages):
 *   the shape filling the canvas, as those systems expect.
 * - resources/icon.png (512 px): the Linux window icon (Electron reads no SVG).
 *
 * The .icns is put together by iconutil, so this runs on macOS only.
 */
const { app, BrowserWindow } = require('electron')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const SVG = fs.readFileSync(path.join(ROOT, 'resources', 'icon.svg'), 'utf8')

/**
 * The SVG on Apple's grid: its viewBox is 512, the shape a 480 square at 16.
 * Scaled to 412 (824 / 1024 of 512) and moved to 50 (100 / 1024 of 512).
 */
function onAppleGrid(svg) {
  const scale = 412 / 480
  const shift = 50 - 16 * scale
  const open = svg.indexOf('>', svg.indexOf('<svg')) + 1
  const close = svg.lastIndexOf('</svg>')
  return (
    svg.slice(0, open) +
    `<g transform="translate(${shift.toFixed(3)} ${shift.toFixed(3)}) scale(${scale.toFixed(6)})">` +
    svg.slice(open, close) +
    '</g>' +
    svg.slice(close)
  )
}

/** PNG bytes of the SVG at each size, drawn by the page's canvas. */
async function render(win, svg, sizes) {
  const url = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  const out = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image()
    img.src = ${JSON.stringify(url)}
    await img.decode()
    const result = {}
    for (const size of ${JSON.stringify(sizes)}) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, size, size)
      result[size] = canvas.toDataURL('image/png').split(',')[1]
    }
    return result
  })()`)
  const pngs = {}
  for (const [size, b64] of Object.entries(out)) pngs[size] = Buffer.from(b64, 'base64')
  return pngs
}

/** An .ico holding PNG images (Windows Vista and later read them), 256 px the largest. */
function ico(pngs) {
  const sizes = Object.keys(pngs)
    .map(Number)
    .sort((a, b) => a - b)
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  const entries = []
  let offset = 6 + 16 * sizes.length
  for (const size of sizes) {
    const e = Buffer.alloc(16)
    e.writeUInt8(size >= 256 ? 0 : size, 0)
    e.writeUInt8(size >= 256 ? 0 : size, 1)
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(pngs[size].length, 8)
    e.writeUInt32LE(offset, 12)
    offset += pngs[size].length
    entries.push(e)
  }
  return Buffer.concat([header, ...entries, ...sizes.map((s) => pngs[s])])
}

/** An .icns by iconutil, from an iconset of the Apple-grid images. */
function icns(pngs, target) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stempy-icon-'))
  const set = path.join(dir, 'icon.iconset')
  fs.mkdirSync(set)
  for (const base of [16, 32, 128, 256, 512]) {
    fs.writeFileSync(path.join(set, `icon_${base}x${base}.png`), pngs[base])
    fs.writeFileSync(path.join(set, `icon_${base}x${base}@2x.png`), pngs[base * 2])
  }
  execFileSync('iconutil', ['-c', 'icns', set, '-o', target])
  fs.rmSync(dir, { recursive: true, force: true })
}

app.whenReady().then(async () => {
  try {
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
    await win.loadURL('about:blank')
    const mac = await render(win, onAppleGrid(SVG), [16, 32, 64, 128, 256, 512, 1024])
    const full = await render(win, SVG, [16, 24, 32, 48, 64, 128, 256, 512, 1024])
    icns(mac, path.join(ROOT, 'build', 'icon.icns'))
    const small = Object.fromEntries(Object.entries(full).filter(([size]) => Number(size) <= 256))
    fs.writeFileSync(path.join(ROOT, 'build', 'icon.ico'), ico(small))
    fs.writeFileSync(path.join(ROOT, 'build', 'icon.png'), full[1024])
    fs.writeFileSync(path.join(ROOT, 'resources', 'icon.png'), full[512])
    console.log('icons: build/icon.icns, build/icon.ico, build/icon.png, resources/icon.png')
    app.exit(0)
  } catch (e) {
    console.error('icons:', e)
    app.exit(1)
  }
})
