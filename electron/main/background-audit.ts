import crypto from 'node:crypto'
import { BrowserWindow, session } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import type {
  LintIssue,
  ProjectLintReport,
  ProjectState,
  ScreenInfo,
  ScreenLintResult,
} from '../../src/shared/types'
import {
  buildLintDomScript,
  checkContractMeta,
  formatLintReportMarkdown,
  getSafePreviewFileName,
  loadDesignTokenPalette,
  loadLintRules,
  shouldCheckTokenColors,
  type DesignTokenPalette,
  type LintRulesConfig,
} from './design-linter'
import { resolveHtmlIncludes } from './include-resolver'
import { getUiflowDir } from './layout-store'

export interface AuditOptions {
  enableDesignLinter: boolean
  enableAutoPreviews: boolean
}

export interface AuditCallbacks {
  onReportUpdated: (report: ProjectLintReport) => void
  onScreenPreviewSaved?: (screen: ScreenInfo, previewFullPath: string, lintErrors: number) => void
}

function toRawScreenUrl(screenUrl: string): string {
  const url = new URL(screenUrl)
  url.searchParams.set('raw', '1')
  return url.toString()
}

const AUDIT_PARTITION = 'uiflow-audit'

function isLocalAuditUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol === 'data:' || parsed.protocol === 'blob:' || parsed.protocol === 'about:') {
      return true
    }
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    )
  } catch {
    return false
  }
}

export class BackgroundAuditService {
  private win: BrowserWindow | null = null
  private auditFilterInstalled = false
  private noopPaint = () => {}
  private activeProject: ProjectState | null = null
  private options: AuditOptions = { enableDesignLinter: true, enableAutoPreviews: true }
  private queue: string[] = []
  private isProcessing = false
  private generation = 0
  private cacheHashes = new Map<string, string>()
  private resultsByScreen = new Map<string, ScreenLintResult>()
  private callbacks: AuditCallbacks

  constructor(callbacks: AuditCallbacks) {
    this.callbacks = callbacks
  }

  updateOptions(next: Partial<AuditOptions>): void {
    const prev = this.options
    const merged: AuditOptions = { ...prev, ...next }
    const linterChanged = prev.enableDesignLinter !== merged.enableDesignLinter
    const previewsChanged = prev.enableAutoPreviews !== merged.enableAutoPreviews
    this.options = merged

    if (!linterChanged && !previewsChanged) return

    this.generation += 1
    this.queue = []

    if (linterChanged) {
      this.cacheHashes.clear()
      this.resultsByScreen.clear()
    } else if (previewsChanged && merged.enableAutoPreviews) {
      this.cacheHashes.clear()
    }

    if (!merged.enableDesignLinter && !merged.enableAutoPreviews) {
      if (!this.isProcessing) {
        this.destroyWindow()
      }
      this.callbacks.onReportUpdated(this.getReport())
      return
    }

    this.callbacks.onReportUpdated(this.getReport())
  }

  getReport(): ProjectLintReport {
    const screens = this.activeProject?.screens ?? []
    const byScreen: Record<string, ScreenLintResult> = {}
    let passedScreens = 0
    let errorCount = 0
    let warningCount = 0

    for (const screen of screens) {
      const result = this.resultsByScreen.get(screen.id)
      if (result) {
        byScreen[screen.id] = result
        errorCount += result.errors
        warningCount += result.warnings
        if (result.errors === 0 && result.warnings === 0) {
          passedScreens += 1
        }
      }
    }

    return {
      updatedAt: new Date().toISOString(),
      totalScreens: screens.length,
      passedScreens,
      errorCount,
      warningCount,
      isAuditing: this.isProcessing || this.queue.length > 0,
      byScreen,
    }
  }

  async setProject(project: ProjectState | null, activePageSlug?: string): Promise<void> {
    this.generation += 1
    this.queue = []

    const switchedRoot = this.activeProject?.rootPath !== project?.rootPath
    this.activeProject = project

    if (!project) {
      this.cacheHashes.clear()
      this.resultsByScreen.clear()
      this.destroyWindow()
      return
    }

    if (switchedRoot) {
      this.cacheHashes.clear()
      this.resultsByScreen.clear()
    } else {
      // Prune removed screens from results and previews
      const validIds = new Set(project.screens.map((s) => s.id))
      for (const id of [...this.resultsByScreen.keys()]) {
        if (!validIds.has(id)) {
          this.resultsByScreen.delete(id)
          this.cacheHashes.delete(id)
        }
      }
      await this.pruneOrphanPreviews(project)
    }

    if (!this.options.enableDesignLinter && !this.options.enableAutoPreviews) {
      return
    }

    const ordered = this.orderScreensByPriority(project.screens, activePageSlug)
    for (const screen of ordered) {
      this.enqueueScreenId(screen.id, false)
    }
    this.callbacks.onReportUpdated(this.getReport())
    void this.processQueue(this.generation)
  }

  enqueueScreen(screenId: string, force = true): void {
    if (!this.activeProject) return
    if (!this.options.enableDesignLinter && !this.options.enableAutoPreviews) return
    if (force) {
      this.cacheHashes.delete(screenId)
    }
    this.enqueueScreenId(screenId, true)
    void this.processQueue(this.generation)
  }

  enqueueAll(force = true, activePageSlug?: string): void {
    if (!this.activeProject) return
    if (!this.options.enableDesignLinter && !this.options.enableAutoPreviews) return
    if (force) {
      this.cacheHashes.clear()
    }
    const ordered = this.orderScreensByPriority(this.activeProject.screens, activePageSlug)
    for (const screen of ordered) {
      this.enqueueScreenId(screen.id, false)
    }
    void this.processQueue(this.generation)
  }

  async stop(): Promise<void> {
    this.generation += 1
    this.queue = []
    this.activeProject = null
    this.destroyWindow()
  }

  private orderScreensByPriority(screens: ScreenInfo[], activePageSlug?: string): ScreenInfo[] {
    const layout = this.activeProject?.layout ?? {}
    const byVisualOrder = (a: ScreenInfo, b: ScreenInfo): number => {
      const posA = layout[a.id]
      const posB = layout[b.id]
      if (posA && posB) {
        if (Math.abs(posA.y - posB.y) > 24) return posA.y - posB.y
        if (posA.x !== posB.x) return posA.x - posB.x
      } else if (posA) {
        return -1
      } else if (posB) {
        return 1
      }
      return a.title.localeCompare(b.title, undefined, { numeric: true })
    }

    if (!activePageSlug) {
      return [...screens].sort(byVisualOrder)
    }
    const primary = screens.filter((s) => s.pageSlug === activePageSlug).sort(byVisualOrder)
    const rest = screens.filter((s) => s.pageSlug !== activePageSlug).sort(byVisualOrder)
    return [...primary, ...rest]
  }

  private enqueueScreenId(screenId: string, highPriority: boolean): void {
    const existingIdx = this.queue.indexOf(screenId)
    if (existingIdx !== -1) {
      if (!highPriority) return
      this.queue.splice(existingIdx, 1)
    }
    if (highPriority) {
      this.queue.unshift(screenId)
    } else {
      this.queue.push(screenId)
    }
  }

  private ensureWindow(width: number, height: number): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) {
      return this.win
    }
    if (!this.auditFilterInstalled) {
      this.auditFilterInstalled = true
      const auditSession = session.fromPartition(AUDIT_PARTITION)
      auditSession.webRequest.onBeforeRequest((details, callback) => {
        if (isLocalAuditUrl(details.url)) {
          callback({})
        } else {
          // Block external network resources (Google Fonts, CDNs) so offscreen audits stay fast & deterministic
          callback({ cancel: true })
        }
      })
    }
    const win = new BrowserWindow({
      width: Math.max(width, 320),
      height: Math.max(height, 320),
      show: false,
      frame: false,
      enableLargerThanScreen: true,
      backgroundColor: '#ffffff',
      webPreferences: {
        partition: AUDIT_PARTITION,
        offscreen: true,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    })
    win.webContents.on('paint', this.noopPaint)
    win.webContents.setFrameRate(60)
    this.win = win
    return win
  }

  private destroyWindow(): void {
    if (!this.win) return
    const current = this.win
    this.win = null
    try {
      current.webContents.removeListener('paint', this.noopPaint)
    } catch {
      // ignore
    }
    if (!current.isDestroyed()) {
      current.destroy()
    }
  }

  private async computeContextSignature(
    rootPath: string,
    palette: DesignTokenPalette,
    rules: LintRulesConfig,
  ): Promise<string> {
    const hash = crypto.createHash('sha1')
    hash.update(JSON.stringify(palette))
    hash.update(JSON.stringify(rules))
    hash.update(JSON.stringify(this.options))
    hash.update(rootPath)
    const componentsCss = await fs
      .readFile(path.join(rootPath, 'assets', 'components.css'), 'utf8')
      .catch(() => null)
    if (componentsCss !== null) {
      hash.update(componentsCss)
    }
    return hash.digest('hex').slice(0, 12)
  }

  private async processQueue(runGeneration: number): Promise<void> {
    if (this.isProcessing) return
    this.isProcessing = true
    this.callbacks.onReportUpdated(this.getReport())

    let hasDirtyResults = false
    let lastReportEmitAt = 0

    try {
      const initialProject = this.activeProject
      if (!initialProject) return

      // Load token palette, lint rules, and context signature ONCE per queue run
      const [palette, rules] = await Promise.all([
        loadDesignTokenPalette(initialProject.rootPath),
        loadLintRules(initialProject.rootPath),
      ])
      const contextSig = await this.computeContextSignature(initialProject.rootPath, palette, rules)
      const realRootPath = await fs
        .realpath(path.resolve(initialProject.rootPath))
        .catch(() => path.resolve(initialProject.rootPath))
      const includeFileCache = new Map<string, string | null>()

      while (this.queue.length > 0 && runGeneration === this.generation && this.activeProject) {
        const project = this.activeProject
        const screenId = this.queue.shift()!
        const screen = project.screens.find((s) => s.id === screenId)
        if (!screen) continue

        const fullHtmlPath = path.resolve(project.rootPath, screen.relativePath)
        let rawHtml: string
        try {
          rawHtml = await fs.readFile(fullHtmlPath, 'utf8')
        } catch {
          continue
        }

        const resolved = await resolveHtmlIncludes(rawHtml, fullHtmlPath, project.rootPath, {
          markIncludeRoots: false,
          fileCache: includeFileCache,
          realRootPath,
        })
        const contentHash = crypto
          .createHash('sha1')
          .update(resolved.html)
          .update(contextSig)
          .digest('hex')

        if (this.cacheHashes.get(screen.id) === contentHash && this.resultsByScreen.has(screen.id)) {
          continue
        }

        try {
          const result = await this.auditSingleScreen(
            project,
            screen,
            rawHtml,
            palette,
            rules,
            runGeneration,
          )
          if (runGeneration !== this.generation) break
          if (result) {
            this.cacheHashes.set(screen.id, contentHash)
            this.resultsByScreen.set(screen.id, result)
            hasDirtyResults = true
            const now = Date.now()
            if (now - lastReportEmitAt >= 300) {
              lastReportEmitAt = now
              this.callbacks.onReportUpdated(this.getReport())
            }
          }
        } catch {
          // keep queue moving even if a single broken screen fails to render
        }
      }
    } finally {
      // Flush lint-report.md BEFORE clearing isProcessing so isAuditing === false always
      // guarantees an up-to-date .uiflow/lint-report.md on disk.
      if (this.activeProject && runGeneration === this.generation && (hasDirtyResults || this.queue.length === 0)) {
        await this.writeLintReportFile(this.activeProject.rootPath).catch(() => {})
      }
      this.isProcessing = false
      if (
        this.activeProject &&
        this.queue.length > 0 &&
        (this.options.enableDesignLinter || this.options.enableAutoPreviews)
      ) {
        void this.processQueue(this.generation)
        return
      }
      if (this.activeProject && runGeneration === this.generation) {
        this.callbacks.onReportUpdated(this.getReport())
      }
      if (this.queue.length === 0) {
        this.destroyWindow()
      }
    }
  }

  private async auditSingleScreen(
    project: ProjectState,
    screen: ScreenInfo,
    rawHtml: string,
    palette: DesignTokenPalette,
    rules: LintRulesConfig,
    runGeneration: number,
  ): Promise<ScreenLintResult | null> {
    const win = this.ensureWindow(screen.width, screen.height)
    win.setContentSize(Math.max(1, screen.width), Math.max(1, screen.height))
    win.webContents.setZoomFactor(1)

    await Promise.race([
      win.loadURL(toRawScreenUrl(screen.url)).catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 4000)),
    ])
    if (runGeneration !== this.generation) return null

    await win.webContents.executeJavaScript(
      `(async () => {
        if (document.fonts && document.fonts.ready) {
          await Promise.race([
            document.fonts.ready.catch(() => {}),
            new Promise((r) => setTimeout(r, 250)),
          ]);
        }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        await new Promise((r) => setTimeout(r, 30));
      })()`,
    )
    if (runGeneration !== this.generation) return null

    const issues: LintIssue[] = []
    if (this.options.enableDesignLinter) {
      issues.push(...checkContractMeta(rawHtml, screen, project.mode, rules.disabledRules))
      const script = buildLintDomScript({
        screenWidth: screen.width,
        screenHeight: screen.height,
        device: screen.device,
        checkTokenColors: shouldCheckTokenColors(project.designStatus),
        palette,
        rules,
      })
      const domIssues = (await win.webContents.executeJavaScript(script)) as LintIssue[]
      if (Array.isArray(domIssues)) {
        issues.push(...domIssues)
      }
    }

    const errors = issues.filter((i) => i.severity === 'error').length
    const warnings = issues.filter((i) => i.severity === 'warning').length
    let previewRelativePath: string | undefined

    if (this.options.enableAutoPreviews && runGeneration === this.generation) {
      const captured = await win.webContents.capturePage({
        x: 0,
        y: 0,
        width: Math.max(1, screen.width),
        height: Math.max(1, screen.height),
      })
      const size = captured.getSize()
      const maxSide = rules.maxPreviewLongSide
      let outputImg = captured
      if (size.width > maxSide || size.height > maxSide) {
        if (size.width >= size.height) {
          outputImg = captured.resize({ width: maxSide, quality: 'good' })
        } else {
          outputImg = captured.resize({ height: maxSide, quality: 'good' })
        }
      }
      const previewsDir = path.join(getUiflowDir(project.rootPath), 'previews')
      await fs.mkdir(previewsDir, { recursive: true })
      const previewName = getSafePreviewFileName(screen.id)
      const previewFullPath = path.join(previewsDir, previewName)
      await fs.writeFile(previewFullPath, outputImg.toPNG())
      previewRelativePath = `.uiflow/previews/${previewName}`
      this.callbacks.onScreenPreviewSaved?.(screen, previewFullPath, errors)
    }

    return {
      screenId: screen.id,
      relativePath: screen.relativePath,
      title: screen.title,
      errors,
      warnings,
      issues,
      previewRelativePath,
      auditedAt: Date.now(),
    }
  }

  private async writeLintReportFile(rootPath: string): Promise<void> {
    if (!this.options.enableDesignLinter) return
    const dir = getUiflowDir(rootPath)
    await fs.mkdir(dir, { recursive: true })
    const report = this.getReport()
    const md = formatLintReportMarkdown(report)
    await fs.writeFile(path.join(dir, 'lint-report.md'), md, 'utf8')
  }

  private async pruneOrphanPreviews(project: ProjectState): Promise<void> {
    const previewsDir = path.join(getUiflowDir(project.rootPath), 'previews')
    let entries: string[]
    try {
      entries = await fs.readdir(previewsDir)
    } catch {
      return
    }
    const expected = new Set(project.screens.map((s) => getSafePreviewFileName(s.id).toLowerCase()))
    for (const file of entries) {
      if (!expected.has(file.toLowerCase())) {
        await fs.unlink(path.join(previewsDir, file)).catch(() => {})
      }
    }
  }
}
