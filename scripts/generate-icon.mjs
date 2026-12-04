import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii')
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(data.length, 0)
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf])
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const rows = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1)
    rows[rowStart] = 0
    rgba.copy(rows, rowStart + 1, y * width * 4, (y + 1) * width * 4)
  }
  const idat = zlib.deflateSync(rows, { level: 9 })

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function sdRoundedBox(px, py, cx, cy, hx, hy, r) {
  const qx = Math.abs(px - cx) - hx + r
  const qy = Math.abs(py - cy) - hy + r
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
}

/**
 * Generates canonical vector SVG source of the UIFlow app icon
 * (crisp white squircle with subtle rim and black offset rounded squares).
 */
function buildIconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">
  <rect x="16" y="16" width="480" height="480" rx="112" fill="#FFFFFF" stroke="#D2D7E0" stroke-width="6"/>
  <g transform="translate(102 102) scale(1.203125)" stroke="#111216" stroke-width="21" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <rect x="34" y="34" width="120" height="120" rx="24"/>
    <path d="M102 154v44a24 24 0 0 0 24 24h72a24 24 0 0 0 24-24v-72a24 24 0 0 0-24-24h-44"/>
  </g>
</svg>
`
}

/**
 * High-precision 8x8 supersampled renderer matching build/icon.svg,
 * with optical stroke weighting at small Windows taskbar sizes (16-48px)
 * so every HiDPI size renders razor-sharp without upscaling blur.
 */
function renderIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4)
  const samples = size <= 64 ? 8 : 6
  const pad = size <= 24 ? size * 0.02 : size * 0.03
  const boxHalf = size / 2 - pad
  const tileRadius = boxHalf * 2 * (112 / 480)
  const borderWidth = size <= 24 ? 0 : Math.max(1, size * (6 / 480))

  // Slightly bolder & larger glyph at taskbar sizes for crisp pixel contrast
  const glyphRatio = size <= 32 ? 0.66 : size <= 48 ? 0.64 : 0.62
  const glyphSpan = boxHalf * 2 * glyphRatio
  const glyphStart = (size - glyphSpan) / 2
  const strokeWidth256 = size <= 20 ? 27 : size <= 32 ? 25 : size <= 48 ? 23 : 21
  const strokeHalf = strokeWidth256 * 0.5

  // Top-left square: center (94,94), half 60, r 24
  // Bottom-right square: center (162,162), half 60, r 24
  function samplePixel(sx, sy) {
    const tileDist = sdRoundedBox(sx, sy, size / 2, size / 2, boxHalf, boxHalf, tileRadius)
    if (tileDist > 0) {
      return [0, 0, 0, 0]
    }

    let r = 0xff
    let g = 0xff
    let b = 0xff
    if (borderWidth > 0 && tileDist >= -borderWidth) {
      r = 0xd2
      g = 0xd7
      b = 0xe0
    }

    const gx = ((sx - glyphStart) / glyphSpan) * 256
    const gy = ((sy - glyphStart) / glyphSpan) * 256

    const dTop = sdRoundedBox(gx, gy, 94, 94, 60, 60, 24)
    const dBot = sdRoundedBox(gx, gy, 162, 162, 60, 60, 24)

    const onTopStroke = Math.abs(dTop) <= strokeHalf
    const insideTopMask = dTop < -strokeHalf
    const onBotStroke = Math.abs(dBot) <= strokeHalf && !insideTopMask

    if (onTopStroke || onBotStroke) {
      r = 0x11
      g = 0x12
      b = 0x16
    }

    return [r, g, b, 255]
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let sr = 0
      let sg = 0
      let sb = 0
      let sa = 0
      for (let oy = 0; oy < samples; oy += 1) {
        for (let ox = 0; ox < samples; ox += 1) {
          const [r, g, b, a] = samplePixel(x + (ox + 0.5) / samples, y + (oy + 0.5) / samples)
          sr += r * (a / 255)
          sg += g * (a / 255)
          sb += b * (a / 255)
          sa += a
        }
      }
      const total = samples * samples
      const avgA = sa / total
      const idx = (y * size + x) * 4
      if (avgA > 0) {
        const norm = sa / 255
        buf[idx] = Math.round(sr / norm)
        buf[idx + 1] = Math.round(sg / norm)
        buf[idx + 2] = Math.round(sb / norm)
        buf[idx + 3] = Math.round(avgA)
      } else {
        buf[idx] = 0
        buf[idx + 1] = 0
        buf[idx + 2] = 0
        buf[idx + 3] = 0
      }
    }
  }

  return buf
}

function createIcoFromPngs(entries) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2) // ICO
  header.writeUInt16LE(entries.length, 4)

  const dirEntries = []
  let offset = 6 + entries.length * 16

  for (const entry of entries) {
    const rec = Buffer.alloc(16)
    rec[0] = entry.size >= 256 ? 0 : entry.size
    rec[1] = entry.size >= 256 ? 0 : entry.size
    rec[2] = 0
    rec[3] = 0
    rec.writeUInt16LE(1, 4)
    rec.writeUInt16LE(32, 6)
    rec.writeUInt32LE(entry.png.length, 8)
    rec.writeUInt32LE(offset, 12)
    dirEntries.push(rec)
    offset += entry.png.length
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)])
}

const buildDir = path.join(rootDir, 'build')
fs.mkdirSync(buildDir, { recursive: true })

// Full Windows HiDPI icon set so Taskbar, Task Manager, Alt+Tab and Explorer never upscale blurry
const icoSizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
const pngEntries = icoSizes.map((size) => ({
  size,
  png: encodePng(size, size, renderIconRgba(size)),
}))

const icoBuffer = createIcoFromPngs(pngEntries)
const png512 = encodePng(512, 512, renderIconRgba(512))

fs.writeFileSync(path.join(buildDir, 'icon.svg'), buildIconSvg(), 'utf8')
fs.writeFileSync(path.join(buildDir, 'icon.ico'), icoBuffer)
fs.writeFileSync(path.join(buildDir, 'icon.png'), png512)
console.log(
  `[icon] Generated build/icon.svg, build/icon.ico (${icoSizes.length} sizes, ${icoBuffer.length} bytes), and build/icon.png (512x512)`,
)
