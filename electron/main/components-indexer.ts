import fs from 'node:fs/promises'
import path from 'node:path'
import { parseScreenHtml } from './html-parser'
import { getUiflowDir } from './layout-store'
import { extractCssTokens } from './zip-builder'

export interface IndexedComponent {
  relativePath: string
  description: string
  params: string[]
}

export interface IndexedTemplate {
  relativePath: string
  title: string
  width: number
  height: number
  device: string
  description: string
}

async function listHtmlFilesRecursive(baseDir: string, rootPath: string): Promise<string[]> {
  const results: string[] = []
  async function walk(dir: string): Promise<void> {
    let entries
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(full)
      } else if (entry.isFile() && /\.html?$/i.test(entry.name)) {
        results.push(path.relative(rootPath, full).replace(/\\/g, '/'))
      }
    }
  }
  await walk(baseDir)
  return results.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

function extractDescriptionComment(html: string): string {
  const head = html.slice(0, 600)
  const match = /<!--\s*@desc\s+([\s\S]*?)-->/i.exec(head)
  if (!match) return ''
  return match[1].replace(/\s+/g, ' ').trim()
}

function extractTemplateParams(html: string): string[] {
  const params = new Map<string, string>()

  const placeholderRe = /\{\{\{?\s*([a-zA-Z0-9_-]+)(?:\|([^}]*))?\s*\}?\}\}/g
  let match: RegExpExecArray | null
  while ((match = placeholderRe.exec(html)) !== null) {
    const key = match[1]
    if (key === 'else') continue
    const def = match[2]?.trim()
    if (!params.has(key) || (def && !params.get(key))) {
      params.set(key, def ? `${key}="${def}"` : key)
    }
  }

  const ifRe = /\{\{#if\s+([a-zA-Z0-9_-]+)/g
  while ((match = ifRe.exec(html)) !== null) {
    const key = match[1]
    if (!params.has(key)) {
      params.set(key, key)
    }
  }

  return [...params.values()]
}

function extractTopLevelCssClasses(css: string): string[] {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const classRe = /(?:^|[\s,}])\.([a-zA-Z][a-zA-Z0-9_-]*)(?=[\s,.:#\[{>~+]|$)/g
  const classes = new Set<string>()
  let match: RegExpExecArray | null
  while ((match = classRe.exec(stripped)) !== null) {
    classes.add(`.${match[1]}`)
  }
  return [...classes].sort()
}

export async function generateComponentsIndex(rootPath: string): Promise<string> {
  const resolvedRoot = path.resolve(rootPath)
  const [componentFiles, templateFiles, tokens] = await Promise.all([
    listHtmlFilesRecursive(path.join(resolvedRoot, 'components'), resolvedRoot),
    listHtmlFilesRecursive(path.join(resolvedRoot, 'templates'), resolvedRoot),
    extractCssTokens(resolvedRoot),
  ])

  const components: IndexedComponent[] = []
  for (const rel of componentFiles) {
    try {
      const content = await fs.readFile(path.join(resolvedRoot, rel), 'utf8')
      components.push({
        relativePath: rel,
        description: extractDescriptionComment(content),
        params: extractTemplateParams(content),
      })
    } catch {
      // skip unreadable file
    }
  }

  const templates: IndexedTemplate[] = []
  for (const rel of templateFiles) {
    try {
      const content = await fs.readFile(path.join(resolvedRoot, rel), 'utf8')
      const meta = parseScreenHtml(content, path.basename(rel))
      templates.push({
        relativePath: rel,
        title: meta.title,
        width: meta.width,
        height: meta.height,
        device: meta.device,
        description: extractDescriptionComment(content),
      })
    } catch {
      // skip unreadable file
    }
  }

  const componentsCss = await fs
    .readFile(path.join(resolvedRoot, 'assets', 'components.css'), 'utf8')
    .catch(() => '')
  const cssClasses = componentsCss ? extractTopLevelCssClasses(componentsCss) : []

  const lines: string[] = [
    '# UIFlow Design System Index (auto-generated — DO NOT EDIT)',
    '',
  ]

  lines.push('## Master Components (`<!-- @include ../../components/<name>.html ... -->`)')
  if (components.length === 0) {
    lines.push('- (none yet — extract recurring shell/chrome blocks into `components/*.html`)')
  } else {
    for (const c of components) {
      const paramStr = c.params.length > 0 ? ` | params: ${c.params.join(', ')}` : ''
      const descStr = c.description ? ` — ${c.description}` : ''
      lines.push(`- \`${c.relativePath}\`${paramStr}${descStr}`)
    }
  }

  lines.push('', '## Screen Templates (`templates/`)')
  if (templates.length === 0) {
    lines.push('- (none yet — add base shells like `templates/web-shell.html` or `templates/mobile-shell.html`)')
  } else {
    for (const tpl of templates) {
      const descStr = tpl.description ? ` — ${tpl.description}` : ''
      lines.push(`- \`${tpl.relativePath}\` (${tpl.width}x${tpl.height}, ${tpl.device})${descStr}`)
    }
  }

  lines.push('', '## CSS Tokens (`assets/tokens.css`)')
  if (tokens.length === 0) {
    lines.push('- (no CSS custom properties found in `assets/*.css`)')
  } else {
    const colorTokens = tokens.filter(
      (t) =>
        /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(t.value) ||
        /^rgba?\(/i.test(t.value) ||
        /^hsla?\(/i.test(t.value),
    )
    const fontTokens = tokens.filter(
      (t) => !colorTokens.includes(t) && t.name.toLowerCase().includes('font'),
    )
    const otherTokens = tokens.filter(
      (t) => !colorTokens.includes(t) && !fontTokens.includes(t),
    )

    if (colorTokens.length > 0) {
      lines.push(
        `- Colors: ${colorTokens.map((t) => `\`${t.name}\`=${t.value}`).join(', ')}`,
      )
    }
    if (fontTokens.length > 0) {
      lines.push(
        `- Fonts: ${fontTokens.map((t) => `\`${t.name}\`=${t.value}`).join(', ')}`,
      )
    }
    if (otherTokens.length > 0) {
      lines.push(
        `- Other: ${otherTokens.slice(0, 30).map((t) => `\`${t.name}\`=${t.value}`).join(', ')}`,
      )
    }
  }

  if (cssClasses.length > 0) {
    lines.push('', '## Reusable CSS Classes (`assets/components.css`)')
    lines.push(`- ${cssClasses.slice(0, 60).map((c) => `\`${c}\``).join(', ')}`)
  }

  return lines.join('\n') + '\n'
}

export async function writeComponentsIndex(rootPath: string): Promise<string> {
  const content = await generateComponentsIndex(rootPath)
  const dir = getUiflowDir(rootPath)
  await fs.mkdir(dir, { recursive: true })
  const target = path.join(dir, 'components-index.md')
  await fs.writeFile(target, content, 'utf8')
  return content
}
