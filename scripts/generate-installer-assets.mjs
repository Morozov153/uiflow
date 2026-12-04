import { app, BrowserWindow } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

app.commandLine.appendSwitch('force-device-scale-factor', '2')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const buildDir = path.join(rootDir, 'build')
const iconSvg = fs.readFileSync(path.join(buildDir, 'icon.svg'), 'utf8')
const iconDataUri = `data:image/svg+xml;base64,${Buffer.from(iconSvg, 'utf8').toString('base64')}`

const previewArgIndex = process.argv.indexOf('--preview')
const previewDir = previewArgIndex !== -1 ? process.argv[previewArgIndex + 1] : null

/**
 * Encodes Chromium BGRA bitmap buffer into a standard 24-bit uncompressed Windows BMP
 * (bottom-up scanlines, 4-byte row padding) compatible with NSIS MUI2.
 */
function encodeBmp24(width, height, bgra) {
  const rowStride = Math.ceil((width * 3) / 4) * 4
  const pixelBytes = rowStride * height
  const headerSize = 54
  const buf = Buffer.alloc(headerSize + pixelBytes)

  // BITMAPFILEHEADER (14 bytes)
  buf.write('BM', 0, 2, 'ascii')
  buf.writeUInt32LE(headerSize + pixelBytes, 2)
  buf.writeUInt32LE(0, 6)
  buf.writeUInt32LE(headerSize, 10)

  // BITMAPINFOHEADER (40 bytes)
  buf.writeUInt32LE(40, 14)
  buf.writeInt32LE(width, 18)
  buf.writeInt32LE(height, 22) // positive = bottom-up
  buf.writeUInt16LE(1, 26) // planes
  buf.writeUInt16LE(24, 28) // 24-bit RGB
  buf.writeUInt32LE(0, 30) // BI_RGB (uncompressed)
  buf.writeUInt32LE(pixelBytes, 34)
  buf.writeInt32LE(2835, 38) // 72 DPI
  buf.writeInt32LE(2835, 42)
  buf.writeUInt32LE(0, 46)
  buf.writeUInt32LE(0, 50)

  for (let y = 0; y < height; y += 1) {
    const srcRow = (height - 1 - y) * width * 4
    const dstRow = headerSize + y * rowStride
    for (let x = 0; x < width; x += 1) {
      const si = srcRow + x * 4
      const di = dstRow + x * 3
      buf[di] = bgra[si] // B
      buf[di + 1] = bgra[si + 1] // G
      buf[di + 2] = bgra[si + 2] // R
    }
  }
  return buf
}

function buildSidebarHtml() {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 164px;
    height: 314px;
    overflow: hidden;
    background-color: #18191d;
    background-image:
      radial-gradient(circle at 50% 24%, rgba(228, 231, 238, 0.095) 0%, rgba(24, 25, 29, 0) 64%),
      radial-gradient(#2c2e36 1px, transparent 1px);
    background-size: 100% 100%, 14px 14px;
    font-family: 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif;
    color: #eceef2;
    -webkit-font-smoothing: antialiased;
    border-right: 1px solid #2a2d35;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    padding: 28px 14px 18px;
  }
  .top {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }
  .icon-wrap {
    width: 64px;
    height: 64px;
    border-radius: 15px;
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .icon-wrap img {
    width: 64px;
    height: 64px;
    display: block;
  }
  .brand {
    font-size: 18px;
    font-weight: 600;
    letter-spacing: -0.025em;
    color: #f2f4f8;
    line-height: 1.1;
  }
  .ver {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: #b5bbc7;
    background: #23252c;
    border: 1px solid #343844;
    border-radius: 999px;
    padding: 2px 9px;
    line-height: 1.4;
  }
  .artboards {
    width: 122px;
    height: 64px;
    position: relative;
  }
  .board {
    position: absolute;
    border-radius: 6px;
    background: #22242b;
    border: 1px solid #353946;
    box-shadow: 0 6px 14px rgba(0, 0, 0, 0.35);
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .board.a {
    width: 76px;
    height: 52px;
    left: 2px;
    top: 8px;
    border-color: #4f79e6;
  }
  .board.b {
    width: 44px;
    height: 56px;
    right: 2px;
    top: 2px;
    background: #272a32;
  }
  .bar { height: 4px; border-radius: 2px; background: #3b404e; width: 65%; }
  .bar.accent { background: #5a84ec; width: 42%; }
  .box { flex: 1; border-radius: 3px; background: #1a1c22; border: 1px solid #2e323d; }
  .footer {
    text-align: center;
    font-size: 10px;
    line-height: 1.35;
    color: #8b93a3;
    letter-spacing: 0.01em;
  }
</style>
</head>
<body>
  <div class="top">
    <div class="icon-wrap"><img src="${iconDataUri}" alt=""></div>
    <div class="brand">UIFlow</div>
    <div class="ver">v1.0.0</div>
  </div>
  <div class="artboards">
    <div class="board a">
      <div class="bar accent"></div>
      <div class="bar"></div>
      <div class="box"></div>
    </div>
    <div class="board b">
      <div class="bar"></div>
      <div class="box"></div>
    </div>
  </div>
  <div class="footer">HTML Mockup Studio<br>for Windows</div>
</body>
</html>`
}

function buildHeaderHtml() {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 150px;
    height: 57px;
    overflow: hidden;
    background: #ffffff;
    font-family: 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding-right: 14px;
    gap: 8px;
    -webkit-font-smoothing: antialiased;
  }
  .label {
    font-size: 13px;
    font-weight: 600;
    color: #18191d;
    letter-spacing: -0.02em;
  }
  .icon {
    width: 34px;
    height: 34px;
    display: block;
    filter: drop-shadow(0 1px 2px rgba(15, 23, 42, 0.14));
  }
</style>
</head>
<body>
  <span class="label">UIFlow</span>
  <img class="icon" src="${iconDataUri}" alt="">
</body>
</html>`
}

async function renderHtmlToBmp(html, logicalWidth, logicalHeight, bmpOutPath, pngPreviewPath) {
  const scale = 2
  const outWidth = logicalWidth * scale
  const outHeight = logicalHeight * scale
  const win = new BrowserWindow({
    width: logicalWidth,
    height: logicalHeight,
    show: false,
    frame: false,
    useContentSize: true,
    backgroundColor: '#18191d',
    webPreferences: {
      offscreen: true,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  try {
    win.setContentSize(logicalWidth, logicalHeight)
    win.webContents.setZoomFactor(1)
    const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
    await win.loadURL(dataUrl)
    await win.webContents.executeJavaScript(
      `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80))))`,
    )
    const img = await win.webContents.capturePage({
      x: 0,
      y: 0,
      width: logicalWidth,
      height: logicalHeight,
    })
    const size = img.getSize()
    const normalized =
      size.width === outWidth && size.height === outHeight
        ? img
        : img.resize({ width: outWidth, height: outHeight, quality: 'best' })
    const bgra = normalized.toBitmap()
    const bmp = encodeBmp24(outWidth, outHeight, bgra)
    fs.writeFileSync(bmpOutPath, bmp)
    if (pngPreviewPath) {
      fs.mkdirSync(path.dirname(pngPreviewPath), { recursive: true })
      fs.writeFileSync(pngPreviewPath, normalized.toPNG())
    }
    console.log(
      `Generated ${path.relative(rootDir, bmpOutPath)} (${outWidth}x${outHeight}, ${bmp.length} bytes)`,
    )
  } finally {
    win.destroy()
  }
}

app.on('window-all-closed', (event) => {
  event.preventDefault()
})

app.whenReady().then(async () => {
  try {
    await renderHtmlToBmp(
      buildSidebarHtml(),
      164,
      314,
      path.join(buildDir, 'installerSidebar.bmp'),
      previewDir ? path.join(previewDir, 'installer-sidebar-preview.png') : null,
    )
    await renderHtmlToBmp(
      buildHeaderHtml(),
      150,
      57,
      path.join(buildDir, 'installerHeader.bmp'),
      previewDir ? path.join(previewDir, 'installer-header-preview.png') : null,
    )
    app.exit(0)
  } catch (err) {
    console.error(err)
    app.exit(1)
  }
})
