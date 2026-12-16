import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import { buildPdfFromJpegPages, readJpegDimensions } from '../electron/main/pdf-builder'
import {
  buildHandoffMarkdown,
  buildStandaloneHtml,
  createZipBuffer,
  extractCssTokens,
} from '../electron/main/zip-builder'
import type { ScreenInfo } from '../src/shared/types'

const tempDirs: string[] = []

async function createTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await fs.rm(dir, { recursive: true, force: true })
  }
})

describe('zip-builder', () => {
  it('inlines tokens.css and rewrites asset paths for both pages/ and legacy screens/', async () => {
    const dir = await createTempDir('uiflow-zip-')
    await fs.mkdir(path.join(dir, 'assets'), { recursive: true })
    await fs.mkdir(path.join(dir, 'pages', 'page-1'), { recursive: true })

    await fs.writeFile(
      path.join(dir, 'assets', 'tokens.css'),
      `:root {\n  --color-primary: #0d99ff;\n  --radius-md: 10px;\n}\n@font-face { src: url('./Inter.woff2'); }\n`,
      'utf8',
    )
    await fs.writeFile(
      path.join(dir, 'pages', 'page-1', 'login.html'),
      `<!doctype html><html><head><link rel="stylesheet" href="../../assets/tokens.css"></head><body><img src="../../assets/logo.png"></body></html>`,
      'utf8',
    )

    const result = await buildStandaloneHtml(dir, 'pages/page-1/login.html')
    const htmlStr = result.html.toString('utf8')

    expect(htmlStr).toContain('--color-primary: #0d99ff')
    expect(htmlStr).toContain("url('./assets/Inter.woff2')")
    expect(htmlStr).toContain('src="./assets/logo.png"')
    expect(htmlStr).not.toContain('../../assets/')
    expect(result.assetFiles).toEqual(['Inter.woff2', 'logo.png'])
  })

  it('extracts CSS tokens and generates structured HANDOFF.md', async () => {
    const dir = await createTempDir('uiflow-tokens-')
    await fs.mkdir(path.join(dir, 'assets'), { recursive: true })
    await fs.writeFile(
      path.join(dir, 'assets', 'tokens.css'),
      `:root {\n  --bg: #ffffff;\n  --accent: #0d99ff;\n}\n`,
      'utf8',
    )

    const tokens = await extractCssTokens(dir)
    expect(tokens).toEqual([
      { source: 'assets/tokens.css', name: '--bg', value: '#ffffff' },
      { source: 'assets/tokens.css', name: '--accent', value: '#0d99ff' },
    ])

    const screen: ScreenInfo = {
      id: 'pages/page-1/login.html',
      pageSlug: 'page-1',
      fileName: 'login.html',
      relativePath: 'pages/page-1/login.html',
      title: 'Авторизация',
      width: 1440,
      height: 900,
      device: 'desktop',
      url: 'http://127.0.0.1:9999/tok/pages/page-1/login.html',
      updatedAt: 1,
    }

    const md = buildHandoffMarkdown({
      projectName: 'DemoApp',
      locale: 'ru',
      screens: [{ screen, slug: 'login', files: ['login@2x.png', 'login.html'] }],
      pngScale: 2,
      tokens,
      assetFiles: ['logo.png'],
    })

    expect(md).toContain('# DemoApp — UI Handoff')
    expect(md).toContain('1. **Авторизация** (`1440x900`, `desktop`)')
    expect(md).toContain('`--accent` | `#0d99ff`')
    expect(md).toContain('- `assets/logo.png`')
  })

  it('creates a valid ZIP buffer with local headers, deflate payloads, and EOCD signature', () => {
    const sampleText = 'Hello UIFlow handoff '.repeat(20)
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])

    const zip = createZipBuffer([
      { name: 'HANDOFF.md', data: sampleText },
      { name: 'screen@2x.png', data: pngBytes },
    ])

    // Local file header signature (PK\x03\x04) at byte 0
    expect(zip.readUInt32LE(0)).toBe(0x04034b50)
    // End of Central Directory signature (PK\x05\x06) at end - 22
    const eocdOffset = zip.length - 22
    expect(zip.readUInt32LE(eocdOffset)).toBe(0x06054b50)
    expect(zip.readUInt16LE(eocdOffset + 8)).toBe(2)

    // Verify first entry (deflate) decompresses identically
    const method = zip.readUInt16LE(8)
    const compSize = zip.readUInt32LE(18)
    const nameLen = zip.readUInt16LE(26)
    const dataStart = 30 + nameLen
    expect(method).toBe(8)
    const inflated = zlib.inflateRawSync(zip.subarray(dataStart, dataStart + compSize)).toString('utf8')
    expect(inflated).toBe(sampleText)
  })

  it('reuses request-scoped StandaloneHtmlCache across multiple screens cleanly', async () => {
    const dir = await createTempDir('uiflow-zip-cache-')
    await fs.mkdir(path.join(dir, 'assets'), { recursive: true })
    await fs.mkdir(path.join(dir, 'components'), { recursive: true })
    await fs.mkdir(path.join(dir, 'pages', 'page-1'), { recursive: true })

    await fs.writeFile(path.join(dir, 'assets', 'tokens.css'), ':root { --c: #2563eb; }\n', 'utf8')
    await fs.writeFile(path.join(dir, 'components', 'nav.html'), '<nav>{{title}}</nav>', 'utf8')
    await fs.writeFile(
      path.join(dir, 'pages', 'page-1', 'a.html'),
      '<head><link rel="stylesheet" href="../../assets/tokens.css"></head><body><!-- @include ../../components/nav.html title="A" --></body>',
      'utf8',
    )
    await fs.writeFile(
      path.join(dir, 'pages', 'page-1', 'b.html'),
      '<head><link rel="stylesheet" href="../../assets/tokens.css"></head><body><!-- @include ../../components/nav.html title="B" --></body>',
      'utf8',
    )

    const cache = { files: new Map<string, string | null>() }
    const [resA, resB] = await Promise.all([
      buildStandaloneHtml(dir, 'pages/page-1/a.html', cache),
      buildStandaloneHtml(dir, 'pages/page-1/b.html', cache),
    ])
    expect(resA.html.toString('utf8')).toContain('<nav>A</nav>')
    expect(resB.html.toString('utf8')).toContain('<nav>B</nav>')
    expect(resA.html.toString('utf8')).toContain('--c: #2563eb')
    expect(cache.files.size).toBeGreaterThanOrEqual(2)
  })

  it('inlines local image assets as data URLs when inlineAssets is enabled', async () => {
    const dir = await createTempDir('uiflow-html-inline-')
    await fs.mkdir(path.join(dir, 'assets'), { recursive: true })
    await fs.mkdir(path.join(dir, 'pages', 'page-1'), { recursive: true })

    await fs.writeFile(
      path.join(dir, 'assets', 'icon.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="6"/></svg>',
      'utf8',
    )
    await fs.writeFile(
      path.join(dir, 'pages', 'page-1', 'page.html'),
      '<!doctype html><html><body><img src="../../assets/icon.svg" alt="icon"></body></html>',
      'utf8',
    )

    const res = await buildStandaloneHtml(dir, 'pages/page-1/page.html', undefined, {
      inlineAssets: true,
    })
    const html = res.html.toString('utf8')
    expect(html).toContain('data:image/svg+xml;base64,')
    expect(html).not.toContain('./assets/icon.svg')
  })

  it('builds a valid multi-page PDF 1.4 buffer with exact per-page MediaBox and DCTDecode images', () => {
    // Minimal synthetic JPEG streams with SOF0 markers for 2880x1800 and 780x1688
    const makeFakeJpeg = (w: number, h: number) => {
      const buf = Buffer.alloc(17)
      buf[0] = 0xff
      buf[1] = 0xd8 // SOI
      buf[2] = 0xff
      buf[3] = 0xc0 // SOF0
      buf.writeUInt16BE(11, 4) // segment length
      buf[6] = 8 // precision
      buf.writeUInt16BE(h, 7)
      buf.writeUInt16BE(w, 9)
      buf[11] = 3 // components
      buf[15] = 0xff
      buf[16] = 0xd9 // EOI
      return buf
    }

    const desktopJpeg = makeFakeJpeg(2880, 1800)
    const mobileJpeg = makeFakeJpeg(780, 1688)
    expect(readJpegDimensions(desktopJpeg)).toEqual({ width: 2880, height: 1800 })
    expect(readJpegDimensions(mobileJpeg)).toEqual({ width: 780, height: 1688 })

    const pdf = buildPdfFromJpegPages([
      { jpeg: desktopJpeg, cssWidth: 1440, cssHeight: 900 },
      { jpeg: mobileJpeg, cssWidth: 390, cssHeight: 844 },
    ])
    const pdfText = pdf.toString('latin1')
    expect(pdfText.startsWith('%PDF-1.4\n')).toBe(true)
    expect(pdfText).toContain('/Count 2')
    expect(pdfText).toContain('/MediaBox [0 0 1080 675]')
    expect(pdfText).toContain('/MediaBox [0 0 292.5 633]')
    expect(pdfText).toContain('/Width 2880 /Height 1800')
    expect(pdfText).toContain('/Width 780 /Height 1688')
    expect(pdfText).toContain('/Filter /DCTDecode')
    expect(pdfText).toContain('xref\n0 9\n')
    expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true)
  })
})
