import type { DesignStatus, DeviceType } from '../../src/shared/types'

export interface ParsedScreenMeta {
  title: string
  width: number
  height: number
  device: DeviceType
}

export interface ScreenMetaHint {
  title?: string
  width?: number
  height?: number
}

const DEFAULT_DESKTOP_SIZE = { width: 1440, height: 900 }
const DEFAULT_TABLET_SIZE = { width: 768, height: 1024 }
const DEFAULT_MOBILE_SIZE = { width: 390, height: 844 }

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  laquo: '«',
  raquo: '»',
}

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    const lower = code.toLowerCase()
    if (lower.startsWith('#x')) {
      const num = Number.parseInt(lower.slice(2), 16)
      return Number.isFinite(num) ? String.fromCodePoint(num) : match
    }
    if (lower.startsWith('#')) {
      const num = Number.parseInt(lower.slice(1), 10)
      return Number.isFinite(num) ? String.fromCodePoint(num) : match
    }
    return NAMED_ENTITIES[lower] ?? match
  })
}

function extractMetaContent(html: string, metaName: string): string | null {
  const metaTagRegex = /<meta\b[^>]*>/gi
  const target = metaName.toLowerCase()
  let match: RegExpExecArray | null

  while ((match = metaTagRegex.exec(html)) !== null) {
    const tag = match[0]
    const nameMatch = /\bname\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)
    const nameVal = (nameMatch?.[1] ?? nameMatch?.[2] ?? nameMatch?.[3] ?? '').trim().toLowerCase()
    if (nameVal !== target) continue

    const contentMatch = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)
    const contentVal = (contentMatch?.[1] ?? contentMatch?.[2] ?? contentMatch?.[3] ?? '').trim()
    if (contentVal) return decodeHtmlEntities(contentVal)
  }

  return null
}

function parseSizeString(raw: string | null): { width: number; height: number } | null {
  if (!raw) return null
  const match = /(\d{2,5})\s*[x×,\s]\s*(\d{2,5})/i.exec(raw)
  if (!match) return null
  const width = Number.parseInt(match[1], 10)
  const height = Number.parseInt(match[2], 10)
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null
  if (width < 120 || height < 120 || width > 10000 || height > 20000) return null
  return { width, height }
}

function inferDefaultSizeFromName(fileName: string): { width: number; height: number } {
  const lower = fileName.toLowerCase()
  if (/(^|[-_.\s])(mobile|phone|ios|android|mob)([-_.\s]|$)/.test(lower)) {
    return DEFAULT_MOBILE_SIZE
  }
  if (/(^|[-_.\s])(tablet|ipad|tab)([-_.\s]|$)/.test(lower)) {
    return DEFAULT_TABLET_SIZE
  }
  return DEFAULT_DESKTOP_SIZE
}

export function inferDeviceType(width: number, explicit?: string | null): DeviceType {
  const normalized = explicit?.trim().toLowerCase()
  if (normalized === 'mobile' || normalized === 'tablet' || normalized === 'desktop') {
    return normalized
  }
  if (width <= 500) return 'mobile'
  if (width <= 1024) return 'tablet'
  return 'desktop'
}

export function humanizeScreenName(fileName: string): string {
  const base = fileName.replace(/\.html?$/i, '')
  const cleaned = base.replace(/[-_]+/g, ' ').trim()
  if (!cleaned) return 'Screen'
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
}

export function parseScreenHtml(
  html: string,
  fileName: string,
  hint?: ScreenMetaHint,
): ParsedScreenMeta {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)
  const parsedTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : ''

  const metaSize = parseSizeString(extractMetaContent(html, 'uiflow:size'))
  const metaDevice = extractMetaContent(html, 'uiflow:device')

  const hintSize =
    typeof hint?.width === 'number' &&
    typeof hint?.height === 'number' &&
    hint.width >= 120 &&
    hint.height >= 120
      ? { width: Math.round(hint.width), height: Math.round(hint.height) }
      : null

  const size = metaSize ?? hintSize ?? inferDefaultSizeFromName(fileName)
  const device = inferDeviceType(size.width, metaDevice)
  const title = parsedTitle || hint?.title?.trim() || humanizeScreenName(fileName)

  return {
    title,
    width: size.width,
    height: size.height,
    device,
  }
}

export function detectDesignStatus(content: string | null): DesignStatus {
  if (content === null) return 'missing'
  const trimmed = content.trim()
  if (!trimmed) return 'not-configured'
  if (/STATUS\s*:\s*NOT_CONFIGURED/i.test(trimmed)) {
    return 'not-configured'
  }
  return 'ready'
}
