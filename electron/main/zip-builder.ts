import fs from 'node:fs/promises'
import path from 'node:path'
import zlib from 'node:zlib'
import type { ExportScale, Locale, ScreenInfo } from '../../src/shared/types'
import { resolveHtmlIncludes } from './include-resolver'

export interface ZipEntry {
  name: string
  data: Buffer | string
}

export interface ExtractedToken {
  source: string
  name: string
  value: string
}

export interface StandaloneHtmlResult {
  html: Buffer
  assetFiles: string[]
}

const CRC32_TABLE = (() => {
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

export interface StandaloneHtmlCache {
  files: Map<string, string | null>
  realRootPath?: string
}

export function crc32(buf: Buffer): number {
  const nativeCrc32 = (zlib as unknown as { crc32?: (data: Uint8Array) => number }).crc32
  if (typeof nativeCrc32 === 'function') {
    return nativeCrc32(buf) >>> 0
  }
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

export function createZipBuffer(entries: ZipEntry[]): Buffer {
  const now = new Date()
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f)
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f)

  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8')
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8')
    const ext = path.extname(entry.name).toLowerCase()
    const alreadyCompressed = ['.png', '.jpg', '.jpeg', '.webp', '.zip', '.woff2'].includes(ext)
    const method = alreadyCompressed ? 0 : 8
    const comp = method === 8 ? zlib.deflateRawSync(raw, { level: 6 }) : raw
    const sum = crc32(raw)

    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0)
    lh.writeUInt16LE(20, 4)
    lh.writeUInt16LE(0x0800, 6)
    lh.writeUInt16LE(method, 8)
    lh.writeUInt16LE(dosTime, 10)
    lh.writeUInt16LE(dosDate, 12)
    lh.writeUInt32LE(sum, 14)
    lh.writeUInt32LE(comp.length, 18)
    lh.writeUInt32LE(raw.length, 22)
    lh.writeUInt16LE(nameBuf.length, 26)
    lh.writeUInt16LE(0, 28)

    localParts.push(lh, nameBuf, comp)

    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0)
    ch.writeUInt16LE(20, 4)
    ch.writeUInt16LE(20, 6)
    ch.writeUInt16LE(0x0800, 8)
    ch.writeUInt16LE(method, 10)
    ch.writeUInt16LE(dosTime, 12)
    ch.writeUInt16LE(dosDate, 14)
    ch.writeUInt32LE(sum, 16)
    ch.writeUInt32LE(comp.length, 20)
    ch.writeUInt32LE(raw.length, 24)
    ch.writeUInt16LE(nameBuf.length, 28)
    ch.writeUInt16LE(0, 30)
    ch.writeUInt16LE(0, 32)
    ch.writeUInt16LE(0, 34)
    ch.writeUInt16LE(0, 36)
    ch.writeUInt32LE(0, 38)
    ch.writeUInt32LE(offset, 42)

    centralParts.push(ch, nameBuf)
    offset += lh.length + nameBuf.length + comp.length
  }

  const cdBuf = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, cdBuf, eocd])
}

function isInsideDir(baseDir: string, candidate: string): boolean {
  const rel = path.relative(baseDir, candidate)
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel)
}

const INLINE_ASSET_MAX_BYTES = 8 * 1024 * 1024

function guessAssetMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  switch (ext) {
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    case '.svg':
      return 'image/svg+xml'
    case '.ico':
      return 'image/x-icon'
    case '.woff2':
      return 'font/woff2'
    case '.woff':
      return 'font/woff'
    case '.ttf':
      return 'font/ttf'
    case '.otf':
      return 'font/otf'
    default:
      return 'application/octet-stream'
  }
}

export async function buildStandaloneHtml(
  rootPath: string,
  screenRelativePath: string,
  cache?: StandaloneHtmlCache,
  options?: { inlineAssets?: boolean },
): Promise<StandaloneHtmlResult> {
  const resolvedRoot = path.resolve(rootPath)
  const assetsRoot = path.join(resolvedRoot, 'assets')
  const htmlPath = path.resolve(resolvedRoot, screenRelativePath)
  const htmlDir = path.dirname(htmlPath)

  const readCachedUtf8 = async (targetPath: string): Promise<string> => {
    const key = process.platform === 'win32' ? targetPath.toLowerCase() : targetPath
    if (cache?.files.has(key)) {
      const hit = cache.files.get(key)
      if (hit === null || hit === undefined) {
        throw new Error(`Missing cached file: ${targetPath}`)
      }
      return hit
    }
    try {
      const content = await fs.readFile(targetPath, 'utf8')
      cache?.files.set(key, content)
      return content
    } catch (err) {
      cache?.files.set(key, null)
      throw err
    }
  }

  const rawHtml = await fs.readFile(htmlPath, 'utf8')
  const resolvedIncludes = await resolveHtmlIncludes(rawHtml, htmlPath, resolvedRoot, {
    markIncludeRoots: false,
    fileCache: cache?.files,
    realRootPath: cache?.realRootPath,
  })
  let html = resolvedIncludes.html
  const assetFiles = new Set<string>()

  // Inline linked stylesheets from assets/
  const linkRegex =
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+\.css)["'][^>]*>/gi
  const linkMatches = [...html.matchAll(linkRegex)]

  for (const match of linkMatches) {
    const fullTag = match[0]
    const href = match[1]
    if (/^https?:\/\//i.test(href) || href.startsWith('data:')) continue
    const resolvedCss = path.resolve(htmlDir, href)
    if (!isInsideDir(assetsRoot, resolvedCss)) continue
    try {
      let css = await readCachedUtf8(resolvedCss)
      const cssDir = path.dirname(resolvedCss)
      css = css.replace(/url\((['"]?)([^)'"]+)\1\)/g, (orig, quote: string, target: string) => {
        if (/^(https?:|data:)/i.test(target.trim())) return orig
        const resolvedAsset = path.resolve(cssDir, target.split(/[?#]/)[0])
        if (!isInsideDir(assetsRoot, resolvedAsset)) return orig
        const relAsset = path.relative(assetsRoot, resolvedAsset).replace(/\\/g, '/')
        assetFiles.add(relAsset)
        return `url(${quote}./assets/${relAsset}${quote})`
      })
      const relCss = path.relative(assetsRoot, resolvedCss).replace(/\\/g, '/')
      html = html.replace(
        fullTag,
        `<style>\n/* Embedded from assets/${relCss} */\n${css.trim()}\n</style>`,
      )
    } catch {
      // keep original tag if stylesheet is missing
    }
  }

  // Rewrite relative references to assets/<file>
  html = html.replace(
    /(?:\.\.\/|\.\/)+assets\/([a-zA-Z0-9._/-]+)/g,
    (_match, assetRel: string) => {
      const cleaned = assetRel.replace(/^\/+/, '')
      const resolvedAsset = path.resolve(assetsRoot, cleaned)
      if (isInsideDir(assetsRoot, resolvedAsset)) {
        const normalized = path.relative(assetsRoot, resolvedAsset).replace(/\\/g, '/')
        assetFiles.add(normalized)
        return `./assets/${normalized}`
      }
      return `./assets/${cleaned}`
    },
  )

  if (options?.inlineAssets && assetFiles.size > 0) {
    const dataUrlByRel = new Map<string, string>()
    await Promise.all(
      [...assetFiles].map(async (assetRel) => {
        const fullAssetPath = path.resolve(assetsRoot, assetRel)
        if (!isInsideDir(assetsRoot, fullAssetPath)) return
        try {
          const stat = await fs.stat(fullAssetPath)
          if (!stat.isFile() || stat.size > INLINE_ASSET_MAX_BYTES) return
          const buf = await fs.readFile(fullAssetPath)
          const mime = guessAssetMimeType(fullAssetPath)
          dataUrlByRel.set(assetRel, `data:${mime};base64,${buf.toString('base64')}`)
        } catch {
          // keep relative URL if missing
        }
      }),
    )
    if (dataUrlByRel.size > 0) {
      html = html.replace(/\.\/assets\/([a-zA-Z0-9._/-]+)/g, (orig, assetRel: string) => {
        return dataUrlByRel.get(assetRel) ?? orig
      })
    }
  }

  return {
    html: Buffer.from(html, 'utf8'),
    assetFiles: [...assetFiles].sort(),
  }
}

export async function extractCssTokens(rootPath: string): Promise<ExtractedToken[]> {
  const assetsDir = path.join(path.resolve(rootPath), 'assets')
  let fileNames: string[]
  try {
    const entries = await fs.readdir(assetsDir, { withFileTypes: true })
    fileNames = entries
      .filter((entry) => entry.isFile() && /\.css$/i.test(entry.name))
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }

  const tokens: ExtractedToken[] = []
  const tokenRegex = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;{}]+);/g

  for (const fileName of fileNames) {
    try {
      const content = await fs.readFile(path.join(assetsDir, fileName), 'utf8')
      let match: RegExpExecArray | null
      while ((match = tokenRegex.exec(content)) !== null) {
        tokens.push({
          source: `assets/${fileName}`,
          name: match[1].trim(),
          value: match[2].trim(),
        })
      }
    } catch {
      // skip unreadable css
    }
  }

  return tokens
}

export function makeSafeScreenFileSlug(screen: ScreenInfo): string {
  const base = screen.fileName.replace(/\.html?$/i, '')
  const cleaned = base
    .replace(/[^a-zA-Z0-9а-яА-ЯёЁ._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned || 'screen'
}

export interface HandoffScreenSummary {
  screen: ScreenInfo
  slug: string
  files: string[]
}

export function buildHandoffMarkdown(params: {
  projectName: string
  locale: Locale
  screens: HandoffScreenSummary[]
  pngScale: ExportScale
  tokens: ExtractedToken[]
  assetFiles: string[]
}): string {
  const { projectName, locale, screens, pngScale, tokens, assetFiles } = params
  const isRu = locale === 'ru'

  const lines: string[] = [
    `# ${projectName} — UI Handoff`,
    '',
    isRu
      ? 'Пакет макетов сформирован приложением **UIFlow** для точной вёрстки.'
      : 'Mockup handoff bundle generated by **UIFlow** for accurate frontend implementation.',
    '',
    isRu ? '## 1. Экраны и файлы' : '## 1. Screens and Files',
    '',
  ]

  screens.forEach((item, index) => {
    const { screen, files } = item
    lines.push(
      `${index + 1}. **${screen.title}** (\`${screen.width}x${screen.height}\`, \`${screen.device}\`)`,
    )
    for (const file of files) {
      const note = file.endsWith('.png')
        ? isRu
          ? ` — визуальный эталон @${pngScale}x`
          : ` — visual reference @${pngScale}x`
        : file.endsWith('.html')
          ? isRu
            ? ' — автономный HTML со встроенными токенами'
            : ' — standalone HTML with inlined design tokens'
          : file.endsWith('.svg')
            ? isRu
              ? ' — векторный SVG'
              : ' — vector SVG'
            : ''
      lines.push(`   - \`${file}\`${note}`)
    }
  })

  if (tokens.length > 0) {
    lines.push('', isRu ? '## 2. CSS-токены' : '## 2. CSS Design Tokens', '')
    lines.push('| Token | Value | Source |')
    lines.push('| --- | --- | --- |')
    for (const token of tokens) {
      lines.push(
        `| \`${token.name}\` | \`${token.value.replace(/\|/g, '\\|')}\` | \`${token.source}\` |`,
      )
    }
  }

  if (assetFiles.length > 0) {
    lines.push(
      '',
      isRu ? `## ${tokens.length > 0 ? 3 : 2}. Используемые ресурсы (assets/)` : `## ${tokens.length > 0 ? 3 : 2}. Referenced Assets (assets/)`,
      '',
    )
    for (const asset of assetFiles) {
      lines.push(`- \`assets/${asset}\``)
    }
  }

  return lines.join('\n') + '\n'
}
