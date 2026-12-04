import fs from 'node:fs/promises'
import path from 'node:path'
import type {
  LayoutMap,
  Locale,
  PageConfigEntry,
  PageInfo,
  ProjectMetaPatch,
  ProjectMode,
  ProjectState,
  ScreenInfo,
} from '../../src/shared/types'
import { detectDesignStatus, parseScreenHtml, type ScreenMetaHint } from './html-parser'
import {
  readLayout,
  readLegacyManifest,
  readProjectConfig,
  writeLayout,
  writeProjectConfig,
  type LegacyManifestScreen,
} from './layout-store'
import {
  initializeEmptyProject,
  isDirectoryEffectivelyEmpty,
  writeAgentInstructions,
} from './project-initializer'

export interface ProjectManagerDeps {
  buildScreenUrl: (relativePath: string, screenId: string) => string
  getServerBaseUrl: () => string
  trashItem: (fullPath: string) => Promise<void>
  markInternalWrite?: (fullPath: string, ttlMs?: number) => void
}

const CYRILLIC_MAP: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
}

export function slugifyPageName(name: string, fallback = 'page'): string {
  const lowered = name.trim().toLowerCase()
  let transliterated = ''
  for (const char of lowered) {
    transliterated += CYRILLIC_MAP[char] ?? char
  }
  const slug = transliterated
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return slug || fallback
}

function toPosixRelative(rootPath: string, fullPath: string): string {
  return path.relative(rootPath, fullPath).replace(/\\/g, '/')
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.access(target)
    return true
  } catch {
    return false
  }
}

async function isDirectory(target: string): Promise<boolean> {
  try {
    const stat = await fs.stat(target)
    return stat.isDirectory()
  } catch {
    return false
  }
}

async function listHtmlFiles(dirPath: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true })
    return entries
      .filter((entry) => entry.isFile() && /\.html?$/i.test(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  } catch {
    return []
  }
}

function humanizeSlug(slug: string): string {
  if (/^page-(\d+)$/i.test(slug)) {
    return `Page ${slug.slice(5)}`
  }
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function assignMissingPositions(screens: ScreenInfo[], layout: LayoutMap): LayoutMap {
  const nextLayout: LayoutMap = { ...layout }
  const GAP_X = 140
  const GAP_Y = 200
  const MAX_ROW_WIDTH = 5600

  const byPage = new Map<string, ScreenInfo[]>()
  for (const screen of screens) {
    const group = byPage.get(screen.pageSlug) ?? []
    group.push(screen)
    byPage.set(screen.pageSlug, group)
  }

  for (const pageScreens of byPage.values()) {
    let cursorX = 0
    let cursorY = 0
    let rowMaxHeight = 0

    for (const screen of pageScreens) {
      const existing = nextLayout[screen.id]
      if (existing) {
        const rightEdge = existing.x + screen.width + GAP_X
        if (existing.y >= cursorY) {
          if (existing.y > cursorY) {
            cursorY = existing.y
            cursorX = rightEdge
            rowMaxHeight = screen.height
          } else {
            cursorX = Math.max(cursorX, rightEdge)
            rowMaxHeight = Math.max(rowMaxHeight, screen.height)
          }
        }
      }
    }

    for (const screen of pageScreens) {
      if (nextLayout[screen.id]) continue
      if (cursorX > 0 && cursorX + screen.width > MAX_ROW_WIDTH) {
        cursorX = 0
        cursorY += Math.max(rowMaxHeight, 400) + GAP_Y
        rowMaxHeight = 0
      }
      nextLayout[screen.id] = { x: Math.round(cursorX), y: Math.round(cursorY) }
      cursorX += screen.width + GAP_X
      rowMaxHeight = Math.max(rowMaxHeight, screen.height)
    }
  }

  return nextLayout
}

export class ProjectManager {
  private activeRootPath: string | null = null
  private activeProject: ProjectState | null = null
  private screenVersionFloor = new Map<string, number>()
  private readonly deps: ProjectManagerDeps

  constructor(deps: ProjectManagerDeps) {
    this.deps = deps
  }

  getActiveRootPath(): string | null {
    return this.activeRootPath
  }

  getActiveProject(): ProjectState | null {
    return this.activeProject
  }

  bumpScreenVersions(screenIds: string[] | null, stamp: number): void {
    const targets = screenIds ?? (this.activeProject?.screens.map((s) => s.id) ?? [])
    for (const id of targets) {
      const prev = this.screenVersionFloor.get(id) ?? 0
      if (stamp > prev) {
        this.screenVersionFloor.set(id, stamp)
      }
    }
    if (this.activeProject) {
      const targetSet = screenIds ? new Set(screenIds) : null
      this.activeProject = {
        ...this.activeProject,
        screens: this.activeProject.screens.map((screen) =>
          !targetSet || targetSet.has(screen.id)
            ? { ...screen, updatedAt: Math.max(screen.updatedAt, stamp) }
            : screen,
        ),
      }
    }
  }

  closeProject(): void {
    this.activeRootPath = null
    this.activeProject = null
    this.screenVersionFloor.clear()
  }

  async openProject(folderPath: string, locale: Locale): Promise<ProjectState> {
    const resolvedRoot = path.resolve(folderPath)
    if (!(await isDirectory(resolvedRoot))) {
      throw new Error(`UIFLOW_FOLDER_NOT_FOUND:${resolvedRoot}`)
    }

    let wasInitialized = false
    if (await isDirectoryEffectivelyEmpty(resolvedRoot)) {
      await initializeEmptyProject(resolvedRoot, locale)
      wasInitialized = true
    }

    this.activeRootPath = resolvedRoot
    this.screenVersionFloor.clear()
    const state = await this.scanProject(resolvedRoot, wasInitialized)
    this.activeProject = state
    return state
  }

  async refreshActiveProject(): Promise<ProjectState | null> {
    if (!this.activeRootPath) return null
    const state = await this.scanProject(this.activeRootPath, false)
    this.activeProject = state
    return state
  }

  async scanProject(rootPath: string, wasInitialized: boolean): Promise<ProjectState> {
    const resolvedRoot = path.resolve(rootPath)
    const [hasAgentsMd, designContent, storedConfig, storedLayout, legacyManifest] =
      await Promise.all([
        pathExists(path.join(resolvedRoot, 'AGENTS.md')),
        fs.readFile(path.join(resolvedRoot, 'DESIGN.md'), 'utf8').catch(() => null),
        readProjectConfig(resolvedRoot),
        readLayout(resolvedRoot),
        readLegacyManifest(resolvedRoot),
      ])

    const pagesDir = path.join(resolvedRoot, 'pages')
    const screensDir = path.join(resolvedRoot, 'screens')
    const hasPagesDir = await isDirectory(pagesDir)
    const hasScreensDir = await isDirectory(screensDir)
    const rootHtmlFiles = await listHtmlFiles(resolvedRoot)

    let mode: ProjectMode = 'pages'
    if (hasPagesDir) {
      mode = 'pages'
    } else if (hasScreensDir || legacyManifest) {
      mode = 'screens-legacy'
    } else if (rootHtmlFiles.length > 0) {
      mode = 'root-legacy'
    }

    const pages: PageInfo[] = []
    const screens: ScreenInfo[] = []
    const layout: LayoutMap = { ...storedLayout }

    if (mode === 'pages') {
      const diskSlugs = hasPagesDir
        ? (await fs.readdir(pagesDir, { withFileTypes: true }))
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name)
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        : []

      const configuredMap = new Map<string, PageConfigEntry>()
      const orderedSlugs: string[] = []
      if (storedConfig) {
        for (const entry of storedConfig.pages) {
          configuredMap.set(entry.slug, entry)
          if (diskSlugs.includes(entry.slug)) {
            orderedSlugs.push(entry.slug)
          }
        }
      }
      for (const slug of diskSlugs) {
        if (!orderedSlugs.includes(slug)) {
          orderedSlugs.push(slug)
        }
      }

      for (const slug of orderedSlugs) {
        const pageFolder = path.join(pagesDir, slug)
        const htmlFiles = await listHtmlFiles(pageFolder)
        const pageScreens = await this.readScreensFromDirectory(
          resolvedRoot,
          pageFolder,
          slug,
          htmlFiles,
        )
        screens.push(...pageScreens)
        pages.push({
          slug,
          name: configuredMap.get(slug)?.name ?? humanizeSlug(slug),
          folderRelativePath: `pages/${slug}`,
          screenCount: pageScreens.length,
        })
      }
    } else if (mode === 'screens-legacy') {
      const manifestByFile = new Map<string, LegacyManifestScreen>()
      const manifestOrder: string[] = []
      if (legacyManifest) {
        for (const entry of legacyManifest.screens) {
          const normalized = entry.file.replace(/^\.\//, '')
          manifestByFile.set(normalized.toLowerCase(), entry)
          manifestOrder.push(normalized)
        }
      }

      const diskFiles = hasScreensDir ? await listHtmlFiles(screensDir) : []
      const diskRelatives = diskFiles.map((fileName) => `screens/${fileName}`)
      const diskLookup = new Map(diskRelatives.map((rel) => [rel.toLowerCase(), rel]))

      const orderedRelatives: string[] = []
      for (const manifestRel of manifestOrder) {
        const matched = diskLookup.get(manifestRel.toLowerCase())
        if (matched) {
          orderedRelatives.push(matched)
        } else if (await pathExists(path.join(resolvedRoot, manifestRel))) {
          orderedRelatives.push(manifestRel)
        }
      }
      for (const rel of diskRelatives) {
        if (!orderedRelatives.some((item) => item.toLowerCase() === rel.toLowerCase())) {
          orderedRelatives.push(rel)
        }
      }

      for (const relPath of orderedRelatives) {
        const fullPath = path.join(resolvedRoot, relPath)
        const manifestEntry = manifestByFile.get(relPath.toLowerCase())
        const hint: ScreenMetaHint | undefined = manifestEntry
          ? {
              title: manifestEntry.title,
              width: manifestEntry.width,
              height: manifestEntry.height,
            }
          : undefined
        const screen = await this.readSingleScreen(resolvedRoot, fullPath, 'screens', hint)
        if (screen) {
          screens.push(screen)
          if (
            !layout[screen.id] &&
            typeof manifestEntry?.x === 'number' &&
            typeof manifestEntry?.y === 'number'
          ) {
            layout[screen.id] = {
              x: Math.round(manifestEntry.x),
              y: Math.round(manifestEntry.y),
            }
          }
        }
      }

      pages.push({
        slug: 'screens',
        name: storedConfig?.pages.find((p) => p.slug === 'screens')?.name ?? 'Screens',
        folderRelativePath: 'screens',
        screenCount: screens.length,
      })
    } else {
      const rootScreens = await this.readScreensFromDirectory(
        resolvedRoot,
        resolvedRoot,
        'root',
        rootHtmlFiles,
      )
      screens.push(...rootScreens)
      pages.push({
        slug: 'root',
        name: storedConfig?.pages.find((p) => p.slug === 'root')?.name ?? 'Screens',
        folderRelativePath: '',
        screenCount: rootScreens.length,
      })
    }

    const finalLayout = assignMissingPositions(screens, layout)
    const projectName =
      storedConfig?.name?.trim() ||
      legacyManifest?.project?.trim() ||
      path.basename(resolvedRoot)

    return {
      rootPath: resolvedRoot,
      name: projectName,
      mode,
      wasInitialized,
      hasAgentsMd,
      hasDesignMd: designContent !== null,
      designStatus: detectDesignStatus(designContent),
      designSourceMode: storedConfig?.designSourceMode,
      sourceFolders: storedConfig?.sourceFolders ?? [],
      referenceFolders: storedConfig?.referenceFolders ?? [],
      aiReplyLanguage: storedConfig?.aiReplyLanguage,
      pages,
      screens,
      layout: finalLayout,
      serverBaseUrl: this.deps.getServerBaseUrl(),
    }
  }

  async updateProjectMeta(patch: ProjectMetaPatch): Promise<ProjectState> {
    const rootPath = this.requireActiveRoot()
    const currentConfig = (await readProjectConfig(rootPath)) ?? {
      schemaVersion: 1 as const,
      pages: (this.activeProject?.pages ?? []).map((p) => ({ slug: p.slug, name: p.name })),
    }
    const nextConfig = {
      ...currentConfig,
      schemaVersion: 1 as const,
      ...(patch.name !== undefined ? { name: patch.name.trim() || undefined } : {}),
      ...(patch.designSourceMode !== undefined
        ? { designSourceMode: patch.designSourceMode }
        : {}),
      ...(patch.sourceFolders !== undefined ? { sourceFolders: patch.sourceFolders } : {}),
      ...(patch.referenceFolders !== undefined
        ? { referenceFolders: patch.referenceFolders }
        : {}),
      ...(patch.aiReplyLanguage !== undefined
        ? { aiReplyLanguage: patch.aiReplyLanguage }
        : {}),
    }
    await writeProjectConfig(rootPath, nextConfig)
    const state = await this.scanProject(rootPath, false)
    this.activeProject = state
    return state
  }

  private async readScreensFromDirectory(
    rootPath: string,
    dirPath: string,
    pageSlug: string,
    fileNames: string[],
  ): Promise<ScreenInfo[]> {
    const results = await Promise.all(
      fileNames.map((fileName) =>
        this.readSingleScreen(rootPath, path.join(dirPath, fileName), pageSlug),
      ),
    )
    return results.filter((item): item is ScreenInfo => item !== null)
  }

  private async readSingleScreen(
    rootPath: string,
    fullPath: string,
    pageSlug: string,
    hint?: ScreenMetaHint,
  ): Promise<ScreenInfo | null> {
    try {
      const [html, stat] = await Promise.all([
        fs.readFile(fullPath, 'utf8'),
        fs.stat(fullPath),
      ])
      const relativePath = toPosixRelative(rootPath, fullPath)
      const fileName = path.basename(fullPath)
      const meta = parseScreenHtml(html, fileName, hint)
      return {
        id: relativePath,
        pageSlug,
        fileName,
        relativePath,
        title: meta.title,
        width: meta.width,
        height: meta.height,
        device: meta.device,
        url: this.deps.buildScreenUrl(relativePath, relativePath),
        updatedAt: Math.max(Math.round(stat.mtimeMs), this.screenVersionFloor.get(relativePath) ?? 0),
      }
    } catch {
      return null
    }
  }

  async createPage(name: string): Promise<ProjectState> {
    const rootPath = this.requireActiveRoot()
    if (this.activeProject && this.activeProject.mode !== 'pages') {
      throw new Error('Creating pages is only supported in pages/ projects')
    }
    const trimmedName = name.trim()
    if (!trimmedName) {
      throw new Error('Page name cannot be empty')
    }

    const pagesDir = path.join(rootPath, 'pages')
    await fs.mkdir(pagesDir, { recursive: true })

    const baseSlug = slugifyPageName(trimmedName, 'page')
    let candidateSlug = baseSlug
    let suffix = 2
    while (await pathExists(path.join(pagesDir, candidateSlug))) {
      candidateSlug = `${baseSlug}-${suffix}`
      suffix += 1
    }

    const newPageDir = path.join(pagesDir, candidateSlug)
    this.deps.markInternalWrite?.(newPageDir, 3000)
    await fs.mkdir(newPageDir, { recursive: true })

    const currentConfig = (await readProjectConfig(rootPath)) ?? {
      schemaVersion: 1 as const,
      pages: (this.activeProject?.pages ?? []).map((p) => ({ slug: p.slug, name: p.name })),
    }
    const nextPages = [
      ...currentConfig.pages.filter((p) => p.slug !== candidateSlug),
      { slug: candidateSlug, name: trimmedName },
    ]
    await writeProjectConfig(rootPath, { ...currentConfig, schemaVersion: 1, pages: nextPages })

    const state = await this.scanProject(rootPath, false)
    this.activeProject = state
    return state
  }

  async renamePage(slug: string, newName: string): Promise<ProjectState> {
    const rootPath = this.requireActiveRoot()
    if (this.activeProject && this.activeProject.mode !== 'pages') {
      throw new Error('Renaming pages is only supported in pages/ projects')
    }
    const trimmedName = newName.trim()
    if (!trimmedName) {
      throw new Error('Page name cannot be empty')
    }

    const currentPages = (this.activeProject?.pages ?? []).map((p) => ({
      slug: p.slug,
      name: p.name,
    }))
    const found = currentPages.some((p) => p.slug === slug)
    if (!found) {
      throw new Error(`Page not found: ${slug}`)
    }

    const currentConfig = await readProjectConfig(rootPath)
    const nextPages = currentPages.map((p) =>
      p.slug === slug ? { ...p, name: trimmedName } : p,
    )
    await writeProjectConfig(rootPath, { ...(currentConfig ?? {}), schemaVersion: 1, pages: nextPages })

    const state = await this.scanProject(rootPath, false)
    this.activeProject = state
    return state
  }

  async deletePage(slug: string): Promise<ProjectState> {
    const rootPath = this.requireActiveRoot()
    const current = this.activeProject
    if (!current || current.mode !== 'pages') {
      throw new Error('Deleting pages is only supported in pages/ projects')
    }
    const page = current.pages.find((p) => p.slug === slug)
    if (!page) {
      throw new Error(`Page not found: ${slug}`)
    }

    const targetDir = path.resolve(rootPath, page.folderRelativePath)
    const pagesRoot = path.resolve(rootPath, 'pages')
    if (!targetDir.startsWith(pagesRoot + path.sep)) {
      throw new Error('Invalid page path')
    }

    this.deps.markInternalWrite?.(targetDir, 3000)
    await this.deps.trashItem(targetDir)

    const currentConfig = await readProjectConfig(rootPath)
    const nextPages = current.pages
      .filter((p) => p.slug !== slug)
      .map((p) => ({ slug: p.slug, name: p.name }))
    await writeProjectConfig(rootPath, { ...(currentConfig ?? {}), schemaVersion: 1, pages: nextPages })

    const nextLayout: LayoutMap = { ...current.layout }
    for (const screen of current.screens) {
      if (screen.pageSlug === slug) {
        delete nextLayout[screen.id]
      }
    }
    await writeLayout(rootPath, nextLayout)

    const state = await this.scanProject(rootPath, false)
    this.activeProject = state
    return state
  }

  async duplicateScreen(screenId: string): Promise<ProjectState> {
    const rootPath = this.requireActiveRoot()
    const current = this.activeProject
    const sourceScreen = current?.screens.find((s) => s.id === screenId)
    if (!current || !sourceScreen) {
      throw new Error(`Screen not found: ${screenId}`)
    }

    const sourceFull = path.resolve(rootPath, sourceScreen.relativePath)
    const dir = path.dirname(sourceFull)
    const ext = path.extname(sourceFull) || '.html'
    const base = path.basename(sourceFull, ext)

    let targetName = `${base}-copy${ext}`
    let index = 2
    while (await pathExists(path.join(dir, targetName))) {
      targetName = `${base}-copy-${index}${ext}`
      index += 1
    }

    const targetFull = path.join(dir, targetName)
    this.deps.markInternalWrite?.(targetFull)
    await fs.copyFile(sourceFull, targetFull)

    const targetRel = toPosixRelative(rootPath, targetFull)
    const sourcePos = current.layout[sourceScreen.id]
    if (sourcePos) {
      const nextLayout: LayoutMap = {
        ...current.layout,
        [targetRel]: {
          x: sourcePos.x + sourceScreen.width + 60,
          y: sourcePos.y,
        },
      }
      await writeLayout(rootPath, nextLayout)
    }

    const state = await this.scanProject(rootPath, false)
    this.activeProject = state
    return state
  }

  async deleteScreens(screenIds: string[]): Promise<ProjectState> {
    const rootPath = this.requireActiveRoot()
    const current = this.activeProject
    if (!current) {
      throw new Error('No active project')
    }

    const nextLayout: LayoutMap = { ...current.layout }
    for (const id of screenIds) {
      const screen = current.screens.find((s) => s.id === id)
      if (!screen) continue
      const targetFull = path.resolve(rootPath, screen.relativePath)
      const rel = path.relative(rootPath, targetFull)
      if (rel.startsWith('..') || path.isAbsolute(rel)) continue
      this.deps.markInternalWrite?.(targetFull)
      await this.deps.trashItem(targetFull)
      delete nextLayout[id]
    }

    await writeLayout(rootPath, nextLayout)
    const state = await this.scanProject(rootPath, false)
    this.activeProject = state
    return state
  }

  async saveLayout(layout: LayoutMap): Promise<void> {
    const rootPath = this.requireActiveRoot()
    const layoutPath = path.join(rootPath, '.uiflow', 'layout.json')
    this.deps.markInternalWrite?.(layoutPath)
    await writeLayout(rootPath, layout)
    if (this.activeProject) {
      this.activeProject = { ...this.activeProject, layout: { ...layout } }
    }
  }

  async regenerateAgentsMd(locale: Locale): Promise<ProjectState> {
    const rootPath = this.requireActiveRoot()
    this.deps.markInternalWrite?.(path.join(rootPath, 'AGENTS.md'))
    this.deps.markInternalWrite?.(path.join(rootPath, 'CLAUDE.md'))
    await writeAgentInstructions(rootPath, locale)
    const state = await this.scanProject(rootPath, false)
    this.activeProject = state
    return state
  }

  private requireActiveRoot(): string {
    if (!this.activeRootPath) {
      throw new Error('No active project is currently open')
    }
    return this.activeRootPath
  }
}
