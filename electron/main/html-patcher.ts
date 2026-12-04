import fs from 'node:fs/promises'
import path from 'node:path'
import type { ElementPatchPayload } from '../../src/shared/types'

export interface HtmlElementSpan {
  tag: string
  startOffset: number
  openTagEnd: number
  closeTagStart: number
  endOffset: number
  selfClosing: boolean
  children: HtmlElementSpan[]
  parent: HtmlElementSpan | null
}

export interface PatchApplicationResult {
  html: string
  nextPath: string | null
  changed: boolean
}

export interface HistoryStatus {
  canUndo: boolean
  canRedo: boolean
}

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
])

const RAW_TEXT_ELEMENTS = new Set(['script', 'style'])

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function findTagClose(html: string, from: number): number {
  let quote: '"' | "'" | null = null
  for (let i = from; i < html.length; i += 1) {
    const ch = html[i]
    if (quote) {
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === '>') {
      return i
    }
  }
  return -1
}

export function parseBodyElementTree(html: string): HtmlElementSpan | null {
  const stack: HtmlElementSpan[] = []
  let bodyNode: HtmlElementSpan | null = null
  let i = 0
  const len = html.length

  while (i < len) {
    const lt = html.indexOf('<', i)
    if (lt === -1) break

    // Comment (preserve 1:1 child index for top-level @include directives inside <body>)
    if (html.startsWith('<!--', lt)) {
      const endComment = html.indexOf('-->', lt + 4)
      const commentEnd = endComment === -1 ? len : endComment + 3
      const commentBody = html.slice(lt, commentEnd)
      if (/^<!--\s*@include\s+/i.test(commentBody) && stack.length > 0) {
        const parent = stack[stack.length - 1]
        parent.children.push({
          tag: '@include',
          startOffset: lt,
          openTagEnd: commentEnd,
          closeTagStart: commentEnd,
          endOffset: commentEnd,
          selfClosing: true,
          children: [],
          parent,
        })
      }
      i = commentEnd
      continue
    }

    // Doctype / declaration / processing instruction
    if (html[lt + 1] === '!' || html[lt + 1] === '?') {
      const gt = findTagClose(html, lt + 2)
      i = gt === -1 ? len : gt + 1
      continue
    }

    // Closing tag
    if (html[lt + 1] === '/') {
      const gt = html.indexOf('>', lt + 2)
      if (gt === -1) break
      const tagName = html.slice(lt + 2, gt).trim().toLowerCase()
      for (let s = stack.length - 1; s >= 0; s -= 1) {
        if (stack[s].tag === tagName) {
          const popped = stack[s]
          popped.closeTagStart = lt
          popped.endOffset = gt + 1
          stack.length = s
          break
        }
      }
      i = gt + 1
      continue
    }

    // Opening tag
    const tagMatch = /^<([a-zA-Z][a-zA-Z0-9:-]*)/.exec(html.slice(lt, lt + 64))
    if (!tagMatch) {
      i = lt + 1
      continue
    }

    const tagName = tagMatch[1].toLowerCase()
    const gt = findTagClose(html, lt + tagMatch[0].length)
    if (gt === -1) break

    const openTagEnd = gt + 1
    const rawTagHeader = html.slice(lt, openTagEnd)
    const isSelfClosing = VOID_ELEMENTS.has(tagName) || /\/\s*>$/.test(rawTagHeader)

    const parent = stack.length > 0 ? stack[stack.length - 1] : null
    const node: HtmlElementSpan = {
      tag: tagName,
      startOffset: lt,
      openTagEnd,
      closeTagStart: openTagEnd,
      endOffset: openTagEnd,
      selfClosing: isSelfClosing,
      children: [],
      parent,
    }

    if (parent) {
      parent.children.push(node)
    }
    if (tagName === 'body' && !bodyNode) {
      bodyNode = node
    }

    if (RAW_TEXT_ELEMENTS.has(tagName) && !isSelfClosing) {
      const closeRe = new RegExp(`</${tagName}\\s*>`, 'i')
      const rest = html.slice(openTagEnd)
      const closeMatch = closeRe.exec(rest)
      if (closeMatch) {
        node.closeTagStart = openTagEnd + closeMatch.index
        node.endOffset = node.closeTagStart + closeMatch[0].length
        i = node.endOffset
      } else {
        i = openTagEnd
      }
      continue
    }

    if (!isSelfClosing) {
      stack.push(node)
    }
    i = openTagEnd
  }

  return bodyNode
}

export function resolveSpanByPath(
  body: HtmlElementSpan,
  nodePath: string,
): HtmlElementSpan | null {
  const parts = nodePath
    .split('.')
    .map((p) => Number.parseInt(p, 10))
    .filter((n) => Number.isInteger(n) && n >= 0)
  if (parts.length === 0) return null

  let current: HtmlElementSpan = body
  for (const idx of parts) {
    if (idx < 0 || idx >= current.children.length) return null
    current = current.children[idx]
  }
  return current
}

function parseStyleDeclarations(styleText: string): Array<[string, string]> {
  const result: Array<[string, string]> = []
  const chunks = styleText.split(';')
  for (const chunk of chunks) {
    const colon = chunk.indexOf(':')
    if (colon === -1) continue
    const prop = chunk.slice(0, colon).trim().toLowerCase()
    const val = chunk.slice(colon + 1).trim()
    if (prop && val) {
      result.push([prop, val])
    }
  }
  return result
}

function mergeStyleAttribute(openTag: string, updates: Record<string, string | null>): string {
  const styleAttrRe = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i
  const match = styleAttrRe.exec(openTag)
  const existingPairs = match ? parseStyleDeclarations(match[1] ?? match[2] ?? '') : []

  const orderedMap = new Map<string, string>(existingPairs)
  for (const [rawProp, rawVal] of Object.entries(updates)) {
    const prop = rawProp.trim().toLowerCase()
    if (!prop) continue
    if (rawVal === null || rawVal.trim() === '') {
      orderedMap.delete(prop)
    } else {
      orderedMap.set(prop, rawVal.trim())
    }
  }

  const serialized = Array.from(orderedMap.entries())
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ')

  if (match) {
    if (!serialized) {
      return openTag.replace(/\s*\bstyle\s*=\s*(?:"[^"]*"|'[^']*')/i, '')
    }
    const safeVal = serialized.replace(/"/g, '&quot;')
    return (
      openTag.slice(0, match.index) +
      `style="${safeVal}"` +
      openTag.slice(match.index + match[0].length)
    )
  }

  if (!serialized) return openTag
  const safeVal = serialized.replace(/"/g, '&quot;')
  const insertAt = openTag.endsWith('/>') ? openTag.length - 2 : openTag.length - 1
  return `${openTag.slice(0, insertAt)} style="${safeVal}"${openTag.slice(insertAt)}`
}

function buildPathString(node: HtmlElementSpan, body: HtmlElementSpan): string | null {
  const indices: number[] = []
  let curr: HtmlElementSpan | null = node
  while (curr && curr !== body && curr.parent) {
    const idx = curr.parent.children.indexOf(curr)
    if (idx < 0) return null
    indices.unshift(idx)
    curr = curr.parent
  }
  return curr === body ? indices.join('.') : null
}

export function applyHtmlPatch(
  html: string,
  nodePath: string,
  patch: ElementPatchPayload,
): PatchApplicationResult {
  const body = parseBodyElementTree(html)
  if (!body) {
    return { html, nextPath: nodePath, changed: false }
  }

  const target = resolveSpanByPath(body, nodePath)
  if (!target || target.tag === '@include') {
    return { html, nextPath: nodePath, changed: false }
  }

  // 1. Delete element
  if (patch.deleted) {
    let start = target.startOffset
    let end = target.endOffset
    // Trim leading horizontal whitespace on the same line and a single trailing newline if present
    while (start > 0 && (html[start - 1] === ' ' || html[start - 1] === '\t')) {
      start -= 1
    }
    if (html[end] === '\r' && html[end + 1] === '\n') {
      end += 2
    } else if (html[end] === '\n') {
      end += 1
    }
    const nextHtml = html.slice(0, start) + html.slice(end)
    return { html: nextHtml, nextPath: null, changed: nextHtml !== html }
  }

  // 2. Reorder sibling element
  if (patch.reorderDirection && target.parent) {
    const siblings = target.parent.children
    const index = siblings.indexOf(target)
    const swapIdx = patch.reorderDirection === 'up' ? index - 1 : index + 1
    if (index < 0 || swapIdx < 0 || swapIdx >= siblings.length) {
      return { html, nextPath: nodePath, changed: false }
    }

    const first = index < swapIdx ? siblings[index] : siblings[swapIdx]
    const second = index < swapIdx ? siblings[swapIdx] : siblings[index]

    const firstChunk = html.slice(first.startOffset, first.endOffset)
    const between = html.slice(first.endOffset, second.startOffset)
    const secondChunk = html.slice(second.startOffset, second.endOffset)

    const nextHtml =
      html.slice(0, first.startOffset) +
      secondChunk +
      between +
      firstChunk +
      html.slice(second.endOffset)

    const parentPath = buildPathString(target.parent, body)
    const nextPath = parentPath ? `${parentPath}.${swapIdx}` : String(swapIdx)
    return { html: nextHtml, nextPath, changed: nextHtml !== html }
  }

  let nextHtml = html

  // 3. Text update (applied first before openTag length changes, or using offsets from back to front)
  if (typeof patch.text === 'string' && !target.selfClosing) {
    const escaped = escapeHtmlText(patch.text)
    nextHtml =
      nextHtml.slice(0, target.openTagEnd) +
      escaped +
      nextHtml.slice(target.closeTagStart)
  }

  // 4. Style and visibility updates on opening tag
  const styleUpdates: Record<string, string | null> = {}
  if (patch.styles) {
    for (const [k, v] of Object.entries(patch.styles)) {
      styleUpdates[k] = v
    }
  }
  if (typeof patch.visible === 'boolean') {
    styleUpdates['display'] = patch.visible ? null : 'none'
  }

  if (Object.keys(styleUpdates).length > 0) {
    const openTag = nextHtml.slice(target.startOffset, target.openTagEnd)
    const updatedOpenTag = mergeStyleAttribute(openTag, styleUpdates)
    nextHtml =
      nextHtml.slice(0, target.startOffset) +
      updatedOpenTag +
      nextHtml.slice(target.openTagEnd)
  }

  return {
    html: nextHtml,
    nextPath: nodePath,
    changed: nextHtml !== html,
  }
}

const MAX_HISTORY_PER_SCREEN = 50

interface ScreenHistoryEntry {
  undo: string[]
  redo: string[]
}

export class HtmlPatchService {
  private readonly history = new Map<string, ScreenHistoryEntry>()
  private readonly markInternalWrite?: (fullPath: string) => void

  constructor(markInternalWrite?: (fullPath: string) => void) {
    this.markInternalWrite = markInternalWrite
  }

  clearAll(): void {
    this.history.clear()
  }

  clearScreen(screenId: string): void {
    this.history.delete(screenId)
  }

  getHistoryStatus(screenId: string): HistoryStatus {
    const entry = this.history.get(screenId)
    return {
      canUndo: Boolean(entry && entry.undo.length > 0),
      canRedo: Boolean(entry && entry.redo.length > 0),
    }
  }

  async patchElement(
    rootPath: string,
    screenRelativePath: string,
    screenId: string,
    nodePath: string,
    patch: ElementPatchPayload,
  ): Promise<{ changed: boolean; nextPath: string | null; history: HistoryStatus }> {
    const fullPath = path.resolve(rootPath, screenRelativePath)
    const before = await fs.readFile(fullPath, 'utf8')
    const applied = applyHtmlPatch(before, nodePath, patch)

    if (!applied.changed) {
      return {
        changed: false,
        nextPath: applied.nextPath,
        history: this.getHistoryStatus(screenId),
      }
    }

    let entry = this.history.get(screenId)
    if (!entry) {
      entry = { undo: [], redo: [] }
      this.history.set(screenId, entry)
    }
    entry.undo.push(before)
    if (entry.undo.length > MAX_HISTORY_PER_SCREEN) {
      entry.undo.shift()
    }
    entry.redo.length = 0

    this.markInternalWrite?.(fullPath)
    await fs.writeFile(fullPath, applied.html, 'utf8')

    return {
      changed: true,
      nextPath: applied.nextPath,
      history: this.getHistoryStatus(screenId),
    }
  }

  async undo(
    rootPath: string,
    screenRelativePath: string,
    screenId: string,
  ): Promise<{ applied: boolean; history: HistoryStatus }> {
    const entry = this.history.get(screenId)
    if (!entry || entry.undo.length === 0) {
      return { applied: false, history: this.getHistoryStatus(screenId) }
    }

    const fullPath = path.resolve(rootPath, screenRelativePath)
    const current = await fs.readFile(fullPath, 'utf8')
    const previous = entry.undo.pop()!
    entry.redo.push(current)

    this.markInternalWrite?.(fullPath)
    await fs.writeFile(fullPath, previous, 'utf8')

    return { applied: true, history: this.getHistoryStatus(screenId) }
  }

  async redo(
    rootPath: string,
    screenRelativePath: string,
    screenId: string,
  ): Promise<{ applied: boolean; history: HistoryStatus }> {
    const entry = this.history.get(screenId)
    if (!entry || entry.redo.length === 0) {
      return { applied: false, history: this.getHistoryStatus(screenId) }
    }

    const fullPath = path.resolve(rootPath, screenRelativePath)
    const current = await fs.readFile(fullPath, 'utf8')
    const next = entry.redo.pop()!
    entry.undo.push(current)

    this.markInternalWrite?.(fullPath)
    await fs.writeFile(fullPath, next, 'utf8')

    return { applied: true, history: this.getHistoryStatus(screenId) }
  }
}
