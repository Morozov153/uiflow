import fs from 'node:fs/promises'
import path from 'node:path'

export interface IncludeResolveOptions {
  markIncludeRoots?: boolean
  maxDepth?: number
  /** Optional request-scoped cache for component reads during batch exports. */
  fileCache?: Map<string, string | null>
  /** Optional pre-resolved fs.realpath(rootPath) for batch operations. */
  realRootPath?: string
}

export interface IncludeResolveResult {
  html: string
  includedFiles: string[]
  errors: string[]
}

const DEFAULT_MAX_DEPTH = 5
const INCLUDE_DIRECTIVE_RE = /<!--\s*@include\s+([^\s>]+)([\s\S]*?)-->/gi

function isInsideRoot(rootPath: string, candidatePath: string): boolean {
  const rel = path.relative(rootPath, candidatePath)
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel)
}

async function isRealPathInsideRoot(
  rootPath: string,
  candidatePath: string,
  preResolvedRoot?: string,
): Promise<boolean> {
  if (!isInsideRoot(rootPath, candidatePath)) return false
  try {
    const realRoot = preResolvedRoot ?? (await fs.realpath(rootPath))
    const realCandidate = await fs.realpath(candidatePath)
    return isInsideRoot(realRoot, realCandidate)
  } catch {
    return false
  }
}

function escapeHtmlAttrAndText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function parseIncludeParams(rawParams: string): Record<string, string> {
  const params: Record<string, string> = {}
  const attrRe = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))/g
  let match: RegExpExecArray | null
  while ((match = attrRe.exec(rawParams)) !== null) {
    const key = match[1]
    const value = match[2] ?? match[3] ?? match[4] ?? ''
    params[key] = value
  }
  return params
}

export function renderComponentTemplate(
  template: string,
  params: Record<string, string>,
): string {
  let output = template

  // 1. Conditional blocks: {{#if key=="val"}}...{{else}}...{{/if}} or {{#if key}}...{{/if}}
  const ifRe =
    /\{\{#if\s+([a-zA-Z0-9_-]+)(?:\s*(==|!=)\s*(?:"([^"]*)"|'([^']*)'|([^\s}]+)))?\s*\}\}([\s\S]*?)\{\{\/if\}\}/g

  // Support up to 3 passes in case of simple nested blocks
  for (let pass = 0; pass < 3; pass += 1) {
    let replaced = false
    output = output.replace(
      ifRe,
      (
        _match,
        key: string,
        op: string | undefined,
        dqVal: string | undefined,
        sqVal: string | undefined,
        bareVal: string | undefined,
        body: string,
      ) => {
        replaced = true
        const actual = params[key] ?? ''
        let condition = false
        if (op) {
          const expected = dqVal ?? sqVal ?? bareVal ?? ''
          condition = op === '==' ? actual === expected : actual !== expected
        } else {
          condition = actual.trim().length > 0 && actual !== 'false' && actual !== '0'
        }
        const elseSplit = body.split(/\{\{else\}\}/)
        const truthyBranch = elseSplit[0] ?? ''
        const falsyBranch = elseSplit[1] ?? ''
        return condition ? truthyBranch : falsyBranch
      },
    )
    if (!replaced) break
  }

  // 2. Raw unescaped placeholders: {{{key}}} or {{{key|default}}}
  output = output.replace(
    /\{\{\{\s*([a-zA-Z0-9_-]+)(?:\|([^}]*))?\s*\}\}\}/g,
    (_match, key: string, fallback: string | undefined) => {
      const value = params[key]
      if (value !== undefined && value !== '') return value
      return fallback ?? ''
    },
  )

  // 3. Escaped placeholders: {{key}} or {{key|default}}
  output = output.replace(
    /\{\{\s*([a-zA-Z0-9_-]+)(?:\|([^}]*))?\s*\}\}/g,
    (_match, key: string, fallback: string | undefined) => {
      const value = params[key]
      const resolved = value !== undefined && value !== '' ? value : (fallback ?? '')
      return escapeHtmlAttrAndText(resolved)
    },
  )

  return output
}

function countTopLevelElements(fragment: string): { count: number; firstTagEnd: number; firstTagStart: number } {
  const VOID_TAGS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
  ])
  let depth = 0
  let count = 0
  let firstTagStart = -1
  let firstTagEnd = -1
  let i = 0
  const len = fragment.length

  while (i < len) {
    const lt = fragment.indexOf('<', i)
    if (lt === -1) break
    if (fragment.startsWith('<!--', lt)) {
      const end = fragment.indexOf('-->', lt + 4)
      i = end === -1 ? len : end + 3
      continue
    }
    if (fragment[lt + 1] === '!' || fragment[lt + 1] === '?') {
      const gt = fragment.indexOf('>', lt + 2)
      i = gt === -1 ? len : gt + 1
      continue
    }
    if (fragment[lt + 1] === '/') {
      const gt = fragment.indexOf('>', lt + 2)
      depth = Math.max(0, depth - 1)
      i = gt === -1 ? len : gt + 1
      continue
    }
    const tagMatch = /^<([a-zA-Z][a-zA-Z0-9:-]*)/.exec(fragment.slice(lt, lt + 64))
    if (!tagMatch) {
      i = lt + 1
      continue
    }
    let quote: '"' | "'" | null = null
    let gt = -1
    for (let j = lt + tagMatch[0].length; j < len; j += 1) {
      const ch = fragment[j]
      if (quote) {
        if (ch === quote) quote = null
      } else if (ch === '"' || ch === "'") {
        quote = ch
      } else if (ch === '>') {
        gt = j
        break
      }
    }
    if (gt === -1) break
    const rawTag = fragment.slice(lt, gt + 1)
    const tagName = tagMatch[1].toLowerCase()
    const isSelfClosing = VOID_TAGS.has(tagName) || /\/\s*>$/.test(rawTag)

    if (depth === 0) {
      count += 1
      if (firstTagStart === -1) {
        firstTagStart = lt
        firstTagEnd = gt + 1
      }
    }
    if (!isSelfClosing) {
      depth += 1
    }
    i = gt + 1
  }

  return { count, firstTagStart, firstTagEnd }
}

function wrapIncludeRoot(fragment: string, includeRelPath: string): string {
  const safePath = escapeHtmlAttrAndText(includeRelPath)
  const trimmed = fragment.trim()
  const top = countTopLevelElements(trimmed)

  if (top.count === 1 && top.firstTagStart !== -1 && top.firstTagEnd !== -1) {
    const openTag = trimmed.slice(top.firstTagStart, top.firstTagEnd)
    const insertAt = openTag.endsWith('/>') ? openTag.length - 2 : openTag.length - 1
    const markedOpenTag =
      openTag.slice(0, insertAt) +
      ` data-uiflow-include="${safePath}"` +
      openTag.slice(insertAt)
    return (
      trimmed.slice(0, top.firstTagStart) +
      markedOpenTag +
      trimmed.slice(top.firstTagEnd)
    )
  }

  return `<div data-uiflow-include="${safePath}" style="display: contents">${trimmed}</div>`
}

export async function resolveHtmlIncludes(
  html: string,
  htmlFilePath: string,
  rootPath: string,
  options: IncludeResolveOptions = {},
): Promise<IncludeResolveResult> {
  const resolvedRoot = path.resolve(rootPath)
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH
  const markIncludeRoots = Boolean(options.markIncludeRoots)
  const fileCache = options.fileCache
  const realRootPath =
    options.realRootPath ?? (await fs.realpath(resolvedRoot).catch(() => resolvedRoot))
  const includedFiles = new Set<string>()
  const errors: string[] = []

  async function resolveRecursive(
    sourceHtml: string,
    currentFilePath: string,
    depth: number,
    activeStack: Set<string>,
  ): Promise<string> {
    const matches = [...sourceHtml.matchAll(INCLUDE_DIRECTIVE_RE)]
    if (matches.length === 0) return sourceHtml

    let result = ''
    let lastIndex = 0

    for (const match of matches) {
      const fullDirective = match[0]
      const startIndex = match.index ?? 0
      result += sourceHtml.slice(lastIndex, startIndex)
      lastIndex = startIndex + fullDirective.length

      const rawTarget = (match[1] ?? '').trim().replace(/^["']|["']$/g, '')
      const rawParams = match[2] ?? ''

      if (depth >= maxDepth) {
        const err = `Max @include nesting depth (${maxDepth}) exceeded for "${rawTarget}"`
        errors.push(err)
        result += markIncludeRoots
          ? `<div data-uiflow-include-error="1" style="display:none"></div>`
          : `<!-- @include error: ${err} -->`
        continue
      }

      const candidatePath = path.resolve(path.dirname(currentFilePath), rawTarget)
      if (!isInsideRoot(resolvedRoot, candidatePath)) {
        const err = `Blocked @include outside project root: "${rawTarget}"`
        errors.push(err)
        result += markIncludeRoots
          ? `<div data-uiflow-include-error="1" style="display:none"></div>`
          : `<!-- @include error: ${err} -->`
        continue
      }

      const normalizedKey =
        process.platform === 'win32' ? candidatePath.toLowerCase() : candidatePath
      if (activeStack.has(normalizedKey)) {
        const err = `Circular @include detected: "${rawTarget}"`
        errors.push(err)
        result += markIncludeRoots
          ? `<div data-uiflow-include-error="1" style="display:none"></div>`
          : `<!-- @include error: ${err} -->`
        continue
      }

      let componentContent: string
      try {
        if (fileCache && fileCache.has(normalizedKey)) {
          const cached = fileCache.get(normalizedKey)
          if (cached === null || cached === undefined) {
            throw new Error('Cached missing include')
          }
          componentContent = cached
        } else {
          if (!(await isRealPathInsideRoot(resolvedRoot, candidatePath, realRootPath))) {
            const err = `Blocked @include symlink outside project root: "${rawTarget}"`
            errors.push(err)
            result += markIncludeRoots
              ? `<div data-uiflow-include-error="1" style="display:none"></div>`
              : `<!-- @include error: ${err} -->`
            continue
          }
          componentContent = await fs.readFile(candidatePath, 'utf8')
          fileCache?.set(normalizedKey, componentContent)
        }
      } catch {
        fileCache?.set(normalizedKey, null)
        const err = `Missing @include file: "${rawTarget}"`
        errors.push(err)
        result += markIncludeRoots
          ? `<div data-uiflow-include-error="1" style="display:none"></div>`
          : `<!-- @include error: ${err} -->`
        continue
      }

      const relPosix = path.relative(resolvedRoot, candidatePath).replace(/\\/g, '/')
      includedFiles.add(relPosix)

      const params = parseIncludeParams(rawParams)
      const rendered = renderComponentTemplate(componentContent, params)

      const nextStack = new Set(activeStack)
      nextStack.add(normalizedKey)
      const nestedResolved = await resolveRecursive(rendered, candidatePath, depth + 1, nextStack)

      // Only mark root at top-level include inside the screen so index mapping stays 1:1
      if (markIncludeRoots && depth === 0) {
        result += wrapIncludeRoot(nestedResolved, relPosix)
      } else {
        result += nestedResolved
      }
    }

    result += sourceHtml.slice(lastIndex)
    return result
  }

  const rootKey =
    process.platform === 'win32'
      ? path.resolve(htmlFilePath).toLowerCase()
      : path.resolve(htmlFilePath)
  const resolvedHtml = await resolveRecursive(
    html,
    path.resolve(htmlFilePath),
    0,
    new Set([rootKey]),
  )

  return {
    html: resolvedHtml,
    includedFiles: [...includedFiles].sort(),
    errors,
  }
}
