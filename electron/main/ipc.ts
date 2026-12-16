import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, shell } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import type {
  AppInfo,
  AppSettings,
  CreateProjectOptions,
  CssTokenSwatch,
  EditorHistoryStatus,
  ElementPatchPayload,
  ExportBatchOptions,
  ExportProgressEvent,
  ExportResult,
  ExportScale,
  ExportSingleOptions,
  ExportZipOptions,
  LayerRect,
  LayoutMap,
  Locale,
  PatchElementResult,
  ProjectCardMeta,
  ProjectDocsSnapshot,
  ProjectLintReport,
  ProjectMetaPatch,
  ProjectState,
  RecentProject,
  ScreenVersionEntry,
  ThemeMode,
  UndoRedoResult,
  WatcherEvent,
} from '../../src/shared/types'
import { BackgroundAuditService } from './background-audit'
import { writeComponentsIndex } from './components-indexer'
import { ExportCanceledError, ScreenExporter } from './exporter'
import { HtmlPatchService } from './html-patcher'
import { readProjectConfig, writeProjectConfig } from './layout-store'
import {
  generateAgentsMd,
  initializeEmptyProject,
  isDirectoryEffectivelyEmpty,
} from './project-initializer'
import { ProjectManager } from './project-manager'
import { RuntimeHeartbeat } from './runtime-heartbeat'
import { SettingsStore } from './settings-store'
import { VersionHistoryService } from './version-history'
import { ProjectWatcher } from './watcher'
import { WorkspaceServer } from './workspace-server'
import { extractCssTokens, makeSafeScreenFileSlug } from './zip-builder'

const LIGHT_BG = '#ebedf0'
const DARK_BG = '#18191d'

export interface IpcRuntime {
  settingsStore: SettingsStore
  workspaceServer: WorkspaceServer
  projectManager: ProjectManager
  watcher: ProjectWatcher
  exporter: ScreenExporter
  htmlPatcher: HtmlPatchService
  runtimeHeartbeat: RuntimeHeartbeat
  auditService: BackgroundAuditService
  versionHistory: VersionHistoryService
  getMainWindow: () => BrowserWindow | null
}

function sendProjectEvent(getMainWindow: () => BrowserWindow | null, event: WatcherEvent): void {
  const win = getMainWindow()
  if (win && !win.isDestroyed()) {
    win.webContents.send('uiflow:projectEvent', event)
  }
}

function sendExportProgress(
  getMainWindow: () => BrowserWindow | null,
  progress: ExportProgressEvent,
): void {
  const win = getMainWindow()
  if (win && !win.isDestroyed()) {
    win.webContents.send('uiflow:exportProgress', progress)
  }
}

const previewThumbCache = new Map<
  string,
  { mtimeMs: number; size: number; label: string; dataUrl: string }
>()
const MAX_PREVIEW_THUMB_CACHE = 80

async function loadProjectPreviewThumbnails(
  projectPath: string,
  maxItems = 2,
): Promise<Array<{ label: string; dataUrl: string }>> {
  const previewsDir = path.join(projectPath, '.uiflow', 'previews')
  try {
    const entries = await fs.readdir(previewsDir, { withFileTypes: true })
    const pngs = entries.filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.png'))
    if (pngs.length === 0) return []

    const withStats = await Promise.all(
      pngs.map(async (entry) => {
        const fullPath = path.join(previewsDir, entry.name)
        const stat = await fs.stat(fullPath).catch(() => null)
        return stat ? { name: entry.name, fullPath, mtimeMs: stat.mtimeMs, size: stat.size } : null
      }),
    )

    const valid = withStats
      .filter((item): item is NonNullable<typeof item> => Boolean(item && item.size > 0 && item.size < 1_500_000))
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .slice(0, maxItems)

    const results: Array<{ label: string; dataUrl: string }> = []
    for (const item of valid) {
      const cacheKey = process.platform === 'win32' ? item.fullPath.toLowerCase() : item.fullPath
      const cached = previewThumbCache.get(cacheKey)
      if (cached && cached.mtimeMs === item.mtimeMs && cached.size === item.size) {
        results.push({ label: cached.label, dataUrl: cached.dataUrl })
        continue
      }
      const buf = await fs.readFile(item.fullPath).catch(() => null)
      if (!buf) continue
      const rawBase = item.name.replace(/\.png$/i, '')
      const parts = rawBase.split('__')
      const lastSeg = parts[parts.length - 1] || rawBase
      const label = lastSeg.replace(/[-_]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())
      const dataUrl = `data:image/png;base64,${buf.toString('base64')}`
      if (previewThumbCache.size >= MAX_PREVIEW_THUMB_CACHE) {
        const firstKey = previewThumbCache.keys().next().value
        if (firstKey) previewThumbCache.delete(firstKey)
      }
      previewThumbCache.set(cacheKey, {
        mtimeMs: item.mtimeMs,
        size: item.size,
        label,
        dataUrl,
      })
      results.push({ label, dataUrl })
    }
    return results
  } catch {
    return []
  }
}

async function enrichRecentProjects(projects: RecentProject[]): Promise<RecentProject[]> {
  return Promise.all(
    projects.map(async (proj) => {
      const existsAsDir = await fs
        .stat(proj.path)
        .then((s) => s.isDirectory())
        .catch(() => false)
      return {
        ...proj,
        missing: existsAsDir ? undefined : true,
        previews: existsAsDir ? await loadProjectPreviewThumbnails(proj.path, 2) : [],
      }
    }),
  )
}

export function registerIpcHandlers(runtime: IpcRuntime): void {
  const {
    settingsStore,
    workspaceServer,
    projectManager,
    watcher,
    exporter,
    htmlPatcher,
    runtimeHeartbeat,
    auditService,
    versionHistory,
    getMainWindow,
  } = runtime

  const assertMainFrameCaller = (
    event: Electron.IpcMainInvokeEvent,
    channel: string,
  ): void => {
    const win = getMainWindow()
    if (!win || win.isDestroyed()) {
      throw new Error(`Unauthorized IPC caller for channel "${channel}"`)
    }
    const frame = event.senderFrame
    const mainFrame = win.webContents.mainFrame
    const isMainFrame =
      event.sender === win.webContents &&
      Boolean(frame && mainFrame) &&
      frame!.parent === null &&
      frame!.processId === mainFrame.processId &&
      frame!.routingId === mainFrame.routingId
    if (!isMainFrame) {
      throw new Error(`Unauthorized IPC caller for channel "${channel}"`)
    }
  }

  const handle = <Args extends unknown[], Result>(
    channel: string,
    listener: (event: Electron.IpcMainInvokeEvent, ...args: Args) => Result | Promise<Result>,
  ): void => {
    ipcMain.handle(channel, (event, ...args) => {
      assertMainFrameCaller(event, channel)
      return listener(event, ...(args as Args))
    })
  }

  let lastReloadStamp = 0
  const nextReloadStamp = (candidate = 0): number => {
    const now = Math.max(Date.now(), candidate)
    lastReloadStamp = now > lastReloadStamp ? now : lastReloadStamp + 1
    return lastReloadStamp
  }

  handle('app:getInfo', (): AppInfo => {
    return {
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
      electronVersion: process.versions.electron,
      isDev: Boolean(!app.isPackaged && process.env.UIFLOW_DEV_URL),
    }
  })

  handle('app:setWindowTheme', (_event, theme: ThemeMode): void => {
    const safeTheme: ThemeMode = theme === 'light' ? 'light' : 'dark'
    nativeTheme.themeSource = safeTheme
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.setBackgroundColor(safeTheme === 'dark' ? DARK_BG : LIGHT_BG)
    }
  })

  handle('window:minimize', (): void => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.minimize()
    }
  })

  handle('window:toggle-maximize', (): boolean => {
    const win = getMainWindow()
    if (!win || win.isDestroyed()) return false
    if (win.isMaximized()) {
      win.unmaximize()
      return false
    }
    win.maximize()
    return true
  })

  handle('window:close', (): void => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.close()
    }
  })

  handle('window:get-maximized', (): boolean => {
    const win = getMainWindow()
    return Boolean(win && !win.isDestroyed() && win.isMaximized())
  })

  handle('settings:get', async (): Promise<AppSettings> => {
    return settingsStore.getSettings()
  })

  handle(
    'settings:update',
    async (_event, patch: Partial<AppSettings>): Promise<AppSettings> => {
      const updated = await settingsStore.updateSettings(patch)
      if (patch.theme) {
        nativeTheme.themeSource = updated.theme
        const win = getMainWindow()
        if (win && !win.isDestroyed()) {
          win.setBackgroundColor(updated.theme === 'dark' ? DARK_BG : LIGHT_BG)
        }
      }
      if (
        typeof patch.enableDesignLinter === 'boolean' ||
        typeof patch.enableAutoPreviews === 'boolean'
      ) {
        auditService.updateOptions({
          enableDesignLinter: updated.enableDesignLinter,
          enableAutoPreviews: updated.enableAutoPreviews,
        })
        runtimeHeartbeat.updateFeatures({
          linter: updated.enableDesignLinter,
          autoPreviews: updated.enableAutoPreviews,
        })
        const shouldReaudit =
          (patch.enableDesignLinter === true && updated.enableDesignLinter) ||
          (patch.enableAutoPreviews === true && updated.enableAutoPreviews)
        if (shouldReaudit) {
          auditService.enqueueAll(true)
        }
        sendProjectEvent(getMainWindow, {
          type: 'lint-updated',
          report: auditService.getReport(),
        })
      }
      return updated
    },
  )

  handle('recent:get', async (): Promise<RecentProject[]> => {
    const list = await settingsStore.getRecentProjects()
    return enrichRecentProjects(list)
  })

  handle(
    'recent:remove',
    async (_event, projectPath: string): Promise<RecentProject[]> => {
      const list = await settingsStore.removeRecentProject(projectPath)
      return enrichRecentProjects(list)
    },
  )

  handle(
    'recent:togglePin',
    async (_event, projectPath: string): Promise<RecentProject[]> => {
      const list = await settingsStore.togglePinRecentProject(projectPath)
      return enrichRecentProjects(list)
    },
  )

  handle(
    'recent:reorder',
    async (_event, orderedPaths: string[]): Promise<RecentProject[]> => {
      const safePaths = Array.isArray(orderedPaths)
        ? orderedPaths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        : []
      const list = await settingsStore.reorderRecentProjects(safePaths)
      return enrichRecentProjects(list)
    },
  )

  handle(
    'project:readCardMeta',
    async (_event, folderPath: string): Promise<ProjectCardMeta> => {
      const resolved = path.resolve(folderPath)
      const cfg = await readProjectConfig(resolved)
      const recent = (await settingsStore.getRecentProjects()).find(
        (item) => item.path.toLowerCase() === resolved.toLowerCase(),
      )
      return {
        name: cfg?.name?.trim() || recent?.name || path.basename(resolved),
        folderPath: resolved,
        designSourceMode: cfg?.designSourceMode === 'existing' ? 'existing' : 'scratch',
        sourceFolders: Array.isArray(cfg?.sourceFolders) ? cfg.sourceFolders : [],
        referenceFolders: Array.isArray(cfg?.referenceFolders) ? cfg.referenceFolders : [],
      }
    },
  )

  handle(
    'project:updateRecent',
    async (
      _event,
      oldFolderPath: string,
      options: CreateProjectOptions,
    ): Promise<RecentProject[]> => {
      const resolvedNext = path.resolve(options.folderPath)
      const settings = await settingsStore.getSettings()
      await fs.mkdir(resolvedNext, { recursive: true })
      if (await isDirectoryEffectivelyEmpty(resolvedNext)) {
        await initializeEmptyProject(resolvedNext, settings.locale)
      }
      const existingCfg = await readProjectConfig(resolvedNext)
      await writeProjectConfig(resolvedNext, {
        ...(existingCfg ?? { schemaVersion: 1, pages: [] }),
        schemaVersion: 1,
        pages: existingCfg?.pages ?? [],
        name: options.name.trim() || path.basename(resolvedNext),
        designSourceMode: options.designSourceMode,
        sourceFolders: options.sourceFolders,
        referenceFolders: options.referenceFolders,
      })
      const list = await settingsStore.updateRecentProjectEntry(
        oldFolderPath,
        resolvedNext,
        options.name.trim() || path.basename(resolvedNext),
      )
      return enrichRecentProjects(list)
    },
  )

  handle('project:pickFolder', async (): Promise<string | null> => {
    const win = getMainWindow()
    const options: Electron.OpenDialogOptions = {
      properties: ['openDirectory', 'createDirectory'],
    }
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) {
      return null
    }
    return result.filePaths[0]
  })

  handle(
    'fs:resolveDroppedDirectories',
    async (_event, rawPaths: string[]): Promise<string[]> => {
      if (!Array.isArray(rawPaths)) return []
      const seen = new Set<string>()
      const resolved: string[] = []
      for (const candidate of rawPaths) {
        if (typeof candidate !== 'string' || !candidate.trim()) continue
        const full = path.resolve(candidate.trim())
        try {
          const stat = await fs.stat(full)
          const dirPath = stat.isDirectory() ? full : path.dirname(full)
          const key = process.platform === 'win32' ? dirPath.toLowerCase() : dirPath
          if (!seen.has(key)) {
            seen.add(key)
            resolved.push(dirPath)
          }
        } catch {
          // ignore non-existent dropped path
        }
      }
      return resolved
    },
  )

  const openProjectWorkspace = async (
    folderPath: string,
    metaPatch?: ProjectMetaPatch,
  ): Promise<ProjectState> => {
    const settings = await settingsStore.getSettings()
    await fs.mkdir(folderPath, { recursive: true })
    await watcher.stop()
    await runtimeHeartbeat.stop()
    htmlPatcher.clearAll()
    exporter.clearCache()
    workspaceServer.setRootPath(folderPath)

    let state = await projectManager.openProject(folderPath, settings.locale)
    if (metaPatch) {
      state = await projectManager.updateProjectMeta(metaPatch)
    }

    const openedRoot = state.rootPath
    const isStillActive = () => projectManager.getActiveRootPath() === openedRoot

    runtimeHeartbeat.updateFeatures({
      linter: settings.enableDesignLinter,
      autoPreviews: settings.enableAutoPreviews,
      includes: true,
    })
    auditService.updateOptions({
      enableDesignLinter: settings.enableDesignLinter,
      enableAutoPreviews: settings.enableAutoPreviews,
    })

    // Keep fast, UI-critical steps before returning state; run heavy indexing, history snapshots,
    // heartbeat, and background audit asynchronously so the canvas mounts immediately.
    await Promise.all([
      settingsStore.recordRecentProject({
        path: state.rootPath,
        name: state.name,
        pageCount: state.pages.length,
        screenCount: state.screens.length,
      }),
      watcher.watch(state.rootPath, async (changes) => {
        if (!isStillActive() || changes.length === 0) return
        const previous = projectManager.getActiveProject()
        const structureChange = changes.find((c) => c.kind === 'structure-changed')

        if (structureChange && structureChange.kind === 'structure-changed') {
          if (structureChange.reason === 'components' || structureChange.reason === 'assets') {
            await writeComponentsIndex(state.rootPath).catch(() => {})
          }
          const refreshed = await projectManager.refreshActiveProject()
          if (!refreshed || !isStillActive()) return
          const shouldBumpAll =
            structureChange.reason === 'components' || structureChange.reason === 'assets'
          const stamp = shouldBumpAll ? nextReloadStamp() : 0
          if (shouldBumpAll) {
            projectManager.bumpScreenVersions(null, stamp)
          }
          const payloadProject = shouldBumpAll
            ? {
                ...refreshed,
                screens: refreshed.screens.map((s) => ({
                  ...s,
                  updatedAt: Math.max(s.updatedAt, stamp),
                })),
              }
            : refreshed
          sendProjectEvent(getMainWindow, {
            type: 'project-changed',
            reason: structureChange.reason,
            project: payloadProject,
          })
          await auditService.setProject(payloadProject)
          return
        }

        // Batch screen-modified events: refresh project and read settings ONCE for the entire batch
        const [refreshed, latestSettings] = await Promise.all([
          projectManager.refreshActiveProject(),
          settingsStore.getSettings(),
        ])
        if (!refreshed || !isStillActive()) return

        const uniqueRelPaths = Array.from(
          new Set(
            changes
              .filter((c): c is Extract<typeof c, { kind: 'screen-modified' }> => c.kind === 'screen-modified')
              .map((c) => c.relativePath),
          ),
        )
        if (uniqueRelPaths.length === 0) return

        const matchedNextScreens: Array<{
          relPath: string
          nextScreen: ProjectState['screens'][number]
          metaUnchanged: boolean
        }> = []

        for (const relPath of uniqueRelPaths) {
          const lower = relPath.toLowerCase()
          const prevScreen = previous?.screens.find((s) => s.relativePath.toLowerCase() === lower)
          const nextScreen = refreshed.screens.find((s) => s.relativePath.toLowerCase() === lower)
          if (!nextScreen) continue
          const metaUnchanged = Boolean(
            prevScreen &&
              prevScreen.title === nextScreen.title &&
              prevScreen.width === nextScreen.width &&
              prevScreen.height === nextScreen.height &&
              prevScreen.device === nextScreen.device,
          )
          matchedNextScreens.push({ relPath, nextScreen, metaUnchanged })
        }

        if (matchedNextScreens.length === 0) return

        await Promise.all(
          matchedNextScreens.map(async ({ nextScreen }) => {
            htmlPatcher.clearScreen(nextScreen.id)
            const htmlContent = await fs
              .readFile(path.resolve(state.rootPath, nextScreen.relativePath), 'utf8')
              .catch(() => null)
            if (htmlContent !== null && isStillActive()) {
              await versionHistory
                .recordVersion(state.rootPath, nextScreen.id, htmlContent, 'ai', {
                  limit: latestSettings.historyLimitPerScreen,
                })
                .catch(() => {})
            }
          }),
        )

        if (!isStillActive()) return
        const allMetaUnchanged = matchedNextScreens.every((item) => item.metaUnchanged)

        if (allMetaUnchanged) {
          for (const { nextScreen } of matchedNextScreens) {
            const stamp = nextReloadStamp(nextScreen.updatedAt)
            projectManager.bumpScreenVersions([nextScreen.id], stamp)
            sendProjectEvent(getMainWindow, {
              type: 'screen-changed',
              relativePath: nextScreen.relativePath,
              screenId: nextScreen.id,
              updatedAt: stamp,
            })
            auditService.enqueueScreen(nextScreen.id, true)
          }
        } else {
          const stampById = new Map<string, number>()
          for (const { nextScreen } of matchedNextScreens) {
            const stamp = nextReloadStamp(nextScreen.updatedAt)
            stampById.set(nextScreen.id, stamp)
            projectManager.bumpScreenVersions([nextScreen.id], stamp)
          }
          const payloadProject = {
            ...refreshed,
            screens: refreshed.screens.map((s) => {
              const stamp = stampById.get(s.id)
              return stamp !== undefined ? { ...s, updatedAt: stamp } : s
            }),
          }
          sendProjectEvent(getMainWindow, {
            type: 'project-changed',
            reason: 'screens',
            project: payloadProject,
          })
          await auditService.setProject(payloadProject)
        }
      }),
    ])

    const runBackgroundSetup = async () => {
      if (!isStillActive()) return
      if (!state.wasInitialized) {
        await writeComponentsIndex(state.rootPath).catch(() => {})
      }
      if (!isStillActive()) return
      await runtimeHeartbeat.start(state.rootPath).catch(() => {})
      if (process.env.UIFLOW_SMOKE_TEST !== '1' || process.env.UIFLOW_SMOKE_AUDIT === '1') {
        if (!isStillActive()) return
        await versionHistory
          .ensureInitialVersions(state.rootPath, state.screens, settings.historyLimitPerScreen)
          .catch(() => {})
        if (!isStillActive()) return
        await auditService.setProject(state, state.pages[0]?.slug)
      }
    }

    if (process.env.UIFLOW_SMOKE_TEST === '1' && process.env.UIFLOW_SMOKE_AUDIT === '1') {
      await runBackgroundSetup()
    } else {
      void runBackgroundSetup()
    }

    return state
  }

  handle('project:open', async (_event, folderPath: string): Promise<ProjectState> => {
    return openProjectWorkspace(folderPath)
  })

  handle(
    'project:create',
    async (_event, options: CreateProjectOptions): Promise<ProjectState> => {
      const settings = await settingsStore.getSettings()
      return openProjectWorkspace(options.folderPath, {
        name: options.name,
        designSourceMode: options.designSourceMode,
        sourceFolders: options.sourceFolders,
        referenceFolders: options.referenceFolders,
        aiReplyLanguage: settings.locale,
      })
    },
  )

  handle(
    'project:updateMeta',
    async (_event, patch: ProjectMetaPatch): Promise<ProjectState> => {
      const updated = await projectManager.updateProjectMeta(patch)
      await settingsStore.recordRecentProject({
        path: updated.rootPath,
        name: updated.name,
        pageCount: updated.pages.length,
        screenCount: updated.screens.length,
      })
      return updated
    },
  )

  handle('project:getActive', (): ProjectState | null => {
    return projectManager.getActiveProject()
  })

  handle('project:close', async (): Promise<void> => {
    await watcher.stop()
    await runtimeHeartbeat.stop()
    await auditService.stop()
    htmlPatcher.clearAll()
    exporter.clearCache()
    workspaceServer.setRootPath(null)
    projectManager.closeProject()
  })

  handle('page:create', async (_event, name: string): Promise<ProjectState> => {
    const state = await projectManager.createPage(name)
    await settingsStore.recordRecentProject({
      path: state.rootPath,
      name: state.name,
      pageCount: state.pages.length,
      screenCount: state.screens.length,
    })
    return state
  })

  handle(
    'page:rename',
    async (_event, slug: string, newName: string): Promise<ProjectState> => {
      return projectManager.renamePage(slug, newName)
    },
  )

  handle('page:delete', async (_event, slug: string): Promise<ProjectState> => {
    const state = await projectManager.deletePage(slug)
    await settingsStore.recordRecentProject({
      path: state.rootPath,
      name: state.name,
      pageCount: state.pages.length,
      screenCount: state.screens.length,
    })
    await auditService.setProject(state)
    return state
  })

  handle('screen:duplicate', async (_event, screenId: string): Promise<ProjectState> => {
    const state = await projectManager.duplicateScreen(screenId)
    await settingsStore.recordRecentProject({
      path: state.rootPath,
      name: state.name,
      pageCount: state.pages.length,
      screenCount: state.screens.length,
    })
    await auditService.setProject(state)
    return state
  })

  handle('screen:delete', async (_event, screenIds: string[]): Promise<ProjectState> => {
    for (const id of screenIds) {
      htmlPatcher.clearScreen(id)
    }
    const state = await projectManager.deleteScreens(screenIds)
    await settingsStore.recordRecentProject({
      path: state.rootPath,
      name: state.name,
      pageCount: state.pages.length,
      screenCount: state.screens.length,
    })
    await auditService.setProject(state)
    return state
  })

  handle('layout:save', async (_event, layout: LayoutMap): Promise<void> => {
    await projectManager.saveLayout(layout)
  })

  handle('project:readDocs', async (): Promise<ProjectDocsSnapshot> => {
    const rootPath = projectManager.getActiveRootPath()
    if (!rootPath) {
      return {
        agentsMd: null,
        designMd: null,
        componentsIndexMd: null,
        lintReportMd: null,
        agentsModifiedManually: false,
      }
    }
    const [agentsMd, designMd, componentsIndexMd, lintReportMd] = await Promise.all([
      fs.readFile(path.join(rootPath, 'AGENTS.md'), 'utf8').catch(() => null),
      fs.readFile(path.join(rootPath, 'DESIGN.md'), 'utf8').catch(() => null),
      fs
        .readFile(path.join(rootPath, '.uiflow', 'components-index.md'), 'utf8')
        .catch(() => null),
      fs.readFile(path.join(rootPath, '.uiflow', 'lint-report.md'), 'utf8').catch(() => null),
    ])

    let agentsModifiedManually = false
    if (agentsMd !== null) {
      const normalized = agentsMd.replace(/\r\n/g, '\n').trim()
      const ruTemplate = generateAgentsMd('ru').replace(/\r\n/g, '\n').trim()
      const enTemplate = generateAgentsMd('en').replace(/\r\n/g, '\n').trim()
      agentsModifiedManually = normalized !== ruTemplate && normalized !== enTemplate
    }

    return { agentsMd, designMd, componentsIndexMd, lintReportMd, agentsModifiedManually }
  })

  handle('project:readTokens', async (): Promise<CssTokenSwatch[]> => {
    const rootPath = projectManager.getActiveRootPath()
    if (!rootPath) return []
    const tokens = await extractCssTokens(rootPath)
    return tokens.map((token) => {
      const val = token.value.trim()
      const lowerName = token.name.toLowerCase()
      let kind: CssTokenSwatch['kind'] = 'other'
      if (
        /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(val) ||
        /^rgba?\(/i.test(val) ||
        /^hsla?\(/i.test(val)
      ) {
        kind = 'color'
      } else if (lowerName.includes('font')) {
        kind = 'font'
      }
      return {
        source: token.source,
        name: token.name,
        value: val,
        kind,
      }
    })
  })

  handle('agents:regenerate', async (_event, locale?: Locale): Promise<ProjectState> => {
    const effectiveLocale = locale ?? (await settingsStore.getSettings()).locale
    return projectManager.regenerateAgentsMd(effectiveLocale)
  })

  handle('clipboard:writeText', (_event, text: string): void => {
    clipboard.writeText(String(text ?? ''))
  })

  let activeExportController: AbortController | null = null

  handle('export:cancel', (): void => {
    activeExportController?.abort()
  })

  handle(
    'export:copyPng',
    async (
      _event,
      options: { screenId: string; scale?: ExportScale; clip?: LayerRect | null },
    ): Promise<{ bytes: number }> => {
      const project = projectManager.getActiveProject()
      if (!project) throw new Error('No active project')
      const screen = project.screens.find((s) => s.id === options.screenId)
      if (!screen) throw new Error(`Screen not found: ${options.screenId}`)
      const settings = await settingsStore.getSettings()
      const scale = options.scale ?? settings.defaultExportScale
      const controller = new AbortController()
      activeExportController = controller
      try {
        const bytes = await exporter.copyPngToClipboard(
          project.rootPath,
          screen,
          scale,
          options.clip,
          (progress) => sendExportProgress(getMainWindow, progress),
          controller.signal,
        )
        sendExportProgress(getMainWindow, {
          kind: 'copy',
          phase: 'done',
          current: 1,
          total: 1,
          screenTitle: screen.title,
        })
        return { bytes }
      } catch (err) {
        if (err instanceof ExportCanceledError) {
          sendExportProgress(getMainWindow, {
            kind: 'copy',
            phase: 'canceled',
            current: 0,
            total: 1,
          })
          return { bytes: 0 }
        }
        sendExportProgress(getMainWindow, {
          kind: 'copy',
          phase: 'done',
          current: 0,
          total: 1,
        })
        throw err
      } finally {
        if (activeExportController === controller) {
          activeExportController = null
        }
      }
    },
  )

  handle(
    'export:single',
    async (_event, options: ExportSingleOptions): Promise<ExportResult> => {
      const project = projectManager.getActiveProject()
      if (!project) throw new Error('No active project')
      const screen = project.screens.find((s) => s.id === options.screenId)
      if (!screen) throw new Error(`Screen not found: ${options.screenId}`)
      const settings = await settingsStore.getSettings()
      const scale = options.scale ?? settings.defaultExportScale

      const baseSlug = makeSafeScreenFileSlug(screen)
      const layerPart = options.layerLabel
        ? `-${options.layerLabel.replace(/[^a-zA-Z0-9а-яА-ЯёЁ_-]+/g, '-').slice(0, 28)}`
        : ''
      const defaultName =
        options.format === 'svg'
          ? `${baseSlug}${layerPart}.svg`
          : options.format === 'html'
            ? `${baseSlug}.html`
            : options.format === 'pdf'
              ? `${baseSlug}${layerPart}.pdf`
              : `${baseSlug}${layerPart}@${scale}x.${options.format}`

      const filterMap: Record<
        ExportSingleOptions['format'],
        { name: string; extensions: string[] }
      > = {
        png: { name: 'PNG Image', extensions: ['png'] },
        jpg: { name: 'JPEG Image', extensions: ['jpg', 'jpeg'] },
        pdf: { name: 'PDF Document', extensions: ['pdf'] },
        svg: { name: 'SVG Vector', extensions: ['svg'] },
        html: { name: 'HTML Page', extensions: ['html', 'htm'] },
      }

      const win = getMainWindow()
      const saveOptions: Electron.SaveDialogOptions = {
        defaultPath: defaultName,
        filters: [filterMap[options.format]],
      }
      const saveResult = win
        ? await dialog.showSaveDialog(win, saveOptions)
        : await dialog.showSaveDialog(saveOptions)
      if (saveResult.canceled || !saveResult.filePath) {
        return { canceled: true }
      }

      const controller = new AbortController()
      activeExportController = controller
      try {
        const buffer = await exporter.renderSingle(project.rootPath, screen, {
          format: options.format,
          scale,
          clip: options.clip,
          signal: controller.signal,
          progressKind: 'single',
          onProgress: (progress) => sendExportProgress(getMainWindow, progress),
        })
        if (controller.signal.aborted) {
          throw new ExportCanceledError()
        }
        await fs.writeFile(saveResult.filePath, buffer)
        sendExportProgress(getMainWindow, {
          kind: 'single',
          phase: 'done',
          current: 1,
          total: 1,
          screenTitle: screen.title,
        })
        return { filePath: saveResult.filePath, bytes: buffer.byteLength, count: 1 }
      } catch (err) {
        if (err instanceof ExportCanceledError) {
          sendExportProgress(getMainWindow, {
            kind: 'single',
            phase: 'canceled',
            current: 0,
            total: 1,
          })
          return { canceled: true }
        }
        sendExportProgress(getMainWindow, {
          kind: 'single',
          phase: 'done',
          current: 0,
          total: 1,
        })
        throw err
      } finally {
        if (activeExportController === controller) {
          activeExportController = null
        }
      }
    },
  )

  handle(
    'export:batch',
    async (_event, options: ExportBatchOptions): Promise<ExportResult> => {
      const project = projectManager.getActiveProject()
      if (!project) throw new Error('No active project')
      const screenById = new Map(project.screens.map((s) => [s.id, s]))
      const targetScreens = options.screenIds
        .map((id) => screenById.get(id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s))
      if (targetScreens.length === 0) {
        throw new Error('No screens selected for export')
      }

      const settings = await settingsStore.getSettings()
      const scale = options.scale ?? settings.defaultExportScale
      const win = getMainWindow()

      if (options.format === 'pdf') {
        const safeProj =
          project.name.replace(/[^a-zA-Z0-9а-яА-ЯёЁ._-]+/g, '-').toLowerCase() || 'uiflow'
        const defaultName =
          targetScreens.length === 1
            ? `${makeSafeScreenFileSlug(targetScreens[0])}.pdf`
            : `${safeProj}-${targetScreens.length}screens.pdf`
        const saveOptions: Electron.SaveDialogOptions = {
          defaultPath: defaultName,
          filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
        }
        const saveResult = win
          ? await dialog.showSaveDialog(win, saveOptions)
          : await dialog.showSaveDialog(saveOptions)
        if (saveResult.canceled || !saveResult.filePath) {
          return { canceled: true }
        }

        const controller = new AbortController()
        activeExportController = controller
        sendExportProgress(getMainWindow, {
          kind: 'batch',
          phase: 'rendering',
          current: 0,
          total: targetScreens.length,
          screenTitle: targetScreens[0]?.title,
        })
        try {
          const pdfBuffer = await exporter.buildMultiPagePdf({
            rootPath: project.rootPath,
            screens: targetScreens,
            scale,
            signal: controller.signal,
            onProgress: (progress) => sendExportProgress(getMainWindow, progress),
          })
          if (controller.signal.aborted) {
            throw new ExportCanceledError()
          }
          await fs.writeFile(saveResult.filePath, pdfBuffer)
          sendExportProgress(getMainWindow, {
            kind: 'batch',
            phase: 'done',
            current: targetScreens.length,
            total: targetScreens.length,
          })
          return {
            filePath: saveResult.filePath,
            bytes: pdfBuffer.byteLength,
            count: targetScreens.length,
          }
        } catch (err) {
          if (err instanceof ExportCanceledError) {
            sendExportProgress(getMainWindow, {
              kind: 'batch',
              phase: 'canceled',
              current: 0,
              total: targetScreens.length,
            })
            return { canceled: true }
          }
          sendExportProgress(getMainWindow, {
            kind: 'batch',
            phase: 'done',
            current: 0,
            total: targetScreens.length,
          })
          throw err
        } finally {
          if (activeExportController === controller) {
            activeExportController = null
          }
        }
      }

      // PNG / JPEG / SVG / HTML batch -> pick destination folder and save individual files
      const openOptions: Electron.OpenDialogOptions = {
        properties: ['openDirectory', 'createDirectory'],
      }
      const openResult = win
        ? await dialog.showOpenDialog(win, openOptions)
        : await dialog.showOpenDialog(openOptions)
      if (openResult.canceled || openResult.filePaths.length === 0) {
        return { canceled: true }
      }
      const targetDir = openResult.filePaths[0]

      const controller = new AbortController()
      activeExportController = controller
      sendExportProgress(getMainWindow, {
        kind: 'batch',
        phase: 'rendering',
        current: 0,
        total: targetScreens.length,
        screenTitle: targetScreens[0]?.title,
      })
      try {
        const files = await exporter.renderBatchFiles({
          rootPath: project.rootPath,
          screens: targetScreens,
          format: options.format,
          scale,
          signal: controller.signal,
          onProgress: (progress) => sendExportProgress(getMainWindow, progress),
        })
        if (controller.signal.aborted) {
          throw new ExportCanceledError()
        }
        let totalBytes = 0
        for (const file of files) {
          if (controller.signal.aborted) {
            throw new ExportCanceledError()
          }
          const destPath = path.join(targetDir, file.fileName)
          await fs.writeFile(destPath, file.data)
          totalBytes += file.data.byteLength
        }
        sendExportProgress(getMainWindow, {
          kind: 'batch',
          phase: 'done',
          current: targetScreens.length,
          total: targetScreens.length,
        })
        return { filePath: targetDir, bytes: totalBytes, count: files.length }
      } catch (err) {
        if (err instanceof ExportCanceledError) {
          sendExportProgress(getMainWindow, {
            kind: 'batch',
            phase: 'canceled',
            current: 0,
            total: targetScreens.length,
          })
          return { canceled: true }
        }
        sendExportProgress(getMainWindow, {
          kind: 'batch',
          phase: 'done',
          current: 0,
          total: targetScreens.length,
        })
        throw err
      } finally {
        if (activeExportController === controller) {
          activeExportController = null
        }
      }
    },
  )

  handle(
    'export:zip',
    async (_event, options: ExportZipOptions): Promise<ExportResult> => {
      const project = projectManager.getActiveProject()
      if (!project) throw new Error('No active project')
      const targetScreens = project.screens.filter((s) => options.screenIds.includes(s.id))
      if (targetScreens.length === 0) {
        throw new Error('No screens selected for ZIP export')
      }

      const safeProj = project.name.replace(/[^a-zA-Z0-9а-яА-ЯёЁ._-]+/g, '-').toLowerCase() || 'uiflow'
      const defaultName =
        targetScreens.length === 1
          ? `${makeSafeScreenFileSlug(targetScreens[0])}-handoff.zip`
          : `${safeProj}-${targetScreens.length}screens-handoff.zip`

      const win = getMainWindow()
      const saveOptions: Electron.SaveDialogOptions = {
        defaultPath: defaultName,
        filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
      }
      const saveResult = win
        ? await dialog.showSaveDialog(win, saveOptions)
        : await dialog.showSaveDialog(saveOptions)
      if (saveResult.canceled || !saveResult.filePath) {
        return { canceled: true }
      }

      const settings = await settingsStore.getSettings()
      const controller = new AbortController()
      activeExportController = controller
      sendExportProgress(getMainWindow, {
        kind: 'zip',
        phase: 'rendering',
        current: 0,
        total: targetScreens.length,
        screenTitle: targetScreens[0]?.title,
      })
      try {
        const zipBuffer = await exporter.buildHandoffZip({
          rootPath: project.rootPath,
          projectName: project.name,
          locale: settings.locale,
          screens: targetScreens,
          options,
          signal: controller.signal,
          onProgress: (progress) => sendExportProgress(getMainWindow, progress),
        })
        if (controller.signal.aborted) {
          throw new ExportCanceledError()
        }
        await fs.writeFile(saveResult.filePath, zipBuffer)
        sendExportProgress(getMainWindow, {
          kind: 'zip',
          phase: 'done',
          current: targetScreens.length,
          total: targetScreens.length,
        })
        return { filePath: saveResult.filePath, bytes: zipBuffer.byteLength }
      } catch (err) {
        if (err instanceof ExportCanceledError) {
          sendExportProgress(getMainWindow, {
            kind: 'zip',
            phase: 'canceled',
            current: 0,
            total: targetScreens.length,
          })
          return { canceled: true }
        }
        sendExportProgress(getMainWindow, {
          kind: 'zip',
          phase: 'done',
          current: 0,
          total: targetScreens.length,
        })
        throw err
      } finally {
        if (activeExportController === controller) {
          activeExportController = null
        }
      }
    },
  )

  handle(
    'editor:patchElement',
    async (
      _event,
      screenId: string,
      nodePath: string,
      patch: ElementPatchPayload,
    ): Promise<PatchElementResult> => {
      const project = projectManager.getActiveProject()
      if (!project) throw new Error('No active project')
      const screen = project.screens.find((s) => s.id === screenId)
      if (!screen) throw new Error(`Screen not found: ${screenId}`)
      const patchRes = await htmlPatcher.patchElement(
        project.rootPath,
        screen.relativePath,
        screen.id,
        nodePath,
        patch,
      )
      if (patchRes.changed) {
        const latestSettings = await settingsStore.getSettings()
        const updatedHtml = await fs
          .readFile(path.resolve(project.rootPath, screen.relativePath), 'utf8')
          .catch(() => null)
        if (updatedHtml !== null) {
          await versionHistory
            .recordVersion(project.rootPath, screen.id, updatedHtml, 'editor', {
              limit: latestSettings.historyLimitPerScreen,
            })
            .catch(() => {})
        }
        auditService.enqueueScreen(screen.id, true)
      }
      return patchRes
    },
  )

  handle(
    'editor:undo',
    async (_event, screenId: string): Promise<UndoRedoResult> => {
      const project = projectManager.getActiveProject()
      if (!project) return { applied: false, history: { canUndo: false, canRedo: false } }
      const screen = project.screens.find((s) => s.id === screenId)
      if (!screen) return { applied: false, history: { canUndo: false, canRedo: false } }
      return htmlPatcher.undo(project.rootPath, screen.relativePath, screen.id)
    },
  )

  handle(
    'editor:redo',
    async (_event, screenId: string): Promise<UndoRedoResult> => {
      const project = projectManager.getActiveProject()
      if (!project) return { applied: false, history: { canUndo: false, canRedo: false } }
      const screen = project.screens.find((s) => s.id === screenId)
      if (!screen) return { applied: false, history: { canUndo: false, canRedo: false } }
      return htmlPatcher.redo(project.rootPath, screen.relativePath, screen.id)
    },
  )

  handle(
    'editor:historyStatus',
    (_event, screenId: string): EditorHistoryStatus => {
      return htmlPatcher.getHistoryStatus(screenId)
    },
  )

  handle('lint:getReport', (): ProjectLintReport => {
    return auditService.getReport()
  })

  handle('lint:runScreen', (_event, screenId: string): ProjectLintReport => {
    auditService.enqueueScreen(screenId, true)
    return auditService.getReport()
  })

  handle('lint:runAll', (): ProjectLintReport => {
    auditService.enqueueAll(true)
    return auditService.getReport()
  })

  handle(
    'history:list',
    async (_event, screenId: string): Promise<ScreenVersionEntry[]> => {
      const project = projectManager.getActiveProject()
      if (!project) return []
      const screen = project.screens.find((s) => s.id === screenId)
      if (!screen) return []
      return versionHistory.listVersions(project.rootPath, screen.id, {
        baseUrl: workspaceServer.getBaseUrl(),
        screenRelativePath: screen.relativePath,
      })
    },
  )

  handle(
    'history:restore',
    async (_event, screenId: string, version: number): Promise<ScreenVersionEntry[]> => {
      const project = projectManager.getActiveProject()
      if (!project) throw new Error('No active project')
      const screen = project.screens.find((s) => s.id === screenId)
      if (!screen) throw new Error(`Screen not found: ${screenId}`)
      const settings = await settingsStore.getSettings()
      const nextList = await versionHistory.restoreVersion(
        project.rootPath,
        screen.relativePath,
        screen.id,
        version,
        {
          limit: settings.historyLimitPerScreen,
          baseUrl: workspaceServer.getBaseUrl(),
        },
      )
      htmlPatcher.clearScreen(screen.id)
      auditService.enqueueScreen(screen.id, true)
      return nextList
    },
  )
}

export function createElectronTrashFn(): (fullPath: string) => Promise<void> {
  return async (fullPath: string) => {
    await shell.trashItem(fullPath)
  }
}
