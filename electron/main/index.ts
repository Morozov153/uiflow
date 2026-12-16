import { app, BrowserWindow, Menu, nativeImage, nativeTheme } from 'electron'
import os from 'node:os'
import path from 'node:path'
import { BackgroundAuditService } from './background-audit'
import { ScreenExporter } from './exporter'
import { HtmlPatchService } from './html-patcher'
import { createElectronTrashFn, registerIpcHandlers } from './ipc'
import { ProjectManager } from './project-manager'
import { RuntimeHeartbeat } from './runtime-heartbeat'
import { SettingsStore } from './settings-store'
import { VersionHistoryService } from './version-history'
import { ProjectWatcher } from './watcher'
import { WorkspaceServer } from './workspace-server'

const LIGHT_BG = '#ebedf0'
const DARK_BG = '#18191d'
const APP_DISPLAY_NAME = 'UIFlow'
const APP_USER_MODEL_ID = 'dev.uiflow.desktop'

app.setName(APP_DISPLAY_NAME)
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_USER_MODEL_ID)
}

process.on('uncaughtException', (error) => {
  console.error('[UIFlow] Uncaught main-process exception:', error)
})

process.on('unhandledRejection', (reason) => {
  console.error('[UIFlow] Unhandled main-process rejection:', reason)
})

function resolveAppIconPath(): string {
  const icoPath = path.join(__dirname, '..', 'build', 'icon.ico')
  if (icoPath.includes('app.asar')) {
    return icoPath.replace('app.asar', 'app.asar.unpacked')
  }
  return icoPath
}

function loadAppIcon(): Electron.NativeImage | undefined {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(__dirname, '..', 'build', 'icon.png'),
  ]
  for (const candidate of candidates) {
    const img = nativeImage.createFromPath(candidate)
    if (!img.isEmpty()) return img
  }
  return undefined
}

let mainWindow: BrowserWindow | null = null
let settingsStoreRef: SettingsStore | null = null
let workspaceServer: WorkspaceServer | null = null
let watcher: ProjectWatcher | null = null
let runtimeHeartbeat: RuntimeHeartbeat | null = null
let auditService: BackgroundAuditService | null = null
let exporterService: ScreenExporter | null = null

function getRendererEntry(initialTheme: 'light' | 'dark', initialLocale: 'ru' | 'en'): {
  type: 'url' | 'file'
  target: string
} {
  const devUrl = !app.isPackaged ? process.env.UIFLOW_DEV_URL : undefined
  if (devUrl) {
    return { type: 'url', target: devUrl }
  }
  const sameOriginUrl = workspaceServer?.getAppEntryUrl({
    theme: initialTheme,
    locale: initialLocale,
  })
  if (sameOriginUrl) {
    return { type: 'url', target: sameOriginUrl }
  }
  return {
    type: 'file',
    target: path.join(__dirname, '..', 'dist', 'index.html'),
  }
}

async function createMainWindow(
  initialTheme: 'light' | 'dark',
  initialLocale: 'ru' | 'en',
): Promise<BrowserWindow> {
  const isSmokeTest = process.env.UIFLOW_SMOKE_TEST === '1'
  nativeTheme.themeSource = initialTheme

  const appIconPath = resolveAppIconPath()
  const appIcon = process.platform === 'win32' ? undefined : loadAppIcon()

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    frame: true,
    titleBarStyle: 'hidden',
    thickFrame: true,
    title: APP_DISPLAY_NAME,
    icon: process.platform === 'win32' ? appIconPath : (appIcon ?? appIconPath),
    backgroundColor: initialTheme === 'dark' ? DARK_BG : LIGHT_BG,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      zoomFactor: 1.0,
    },
  })

  // Assign mainWindow before loadURL so early startup IPC calls from the renderer pass assertMainFrameCaller
  mainWindow = win

  // Lock Electron shell zoom strictly at 100% so persisted HostZoomMap entries,
  // Ctrl+Plus/Minus/Wheel, or trackpad pinch gestures never rescale the app chrome.
  const resetShellZoom = (force = false) => {
    if (win.isDestroyed()) return
    const wc = win.webContents
    if (force || wc.getZoomLevel() !== 0) {
      wc.setZoomLevel(0)
    }
    if (force || Math.abs(wc.getZoomFactor() - 1) > 0.001) {
      wc.setZoomFactor(1)
    }
    void wc.setVisualZoomLevelLimits(1, 1).catch(() => {})
  }
  resetShellZoom(true)
  win.webContents.on('dom-ready', () => resetShellZoom(true))
  win.webContents.on('did-finish-load', () => resetShellZoom(true))
  win.webContents.on('did-navigate', () => resetShellZoom(true))
  win.webContents.on('did-navigate-in-page', () => resetShellZoom(true))
  win.webContents.on('zoom-changed', () => resetShellZoom(false))
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !(input.control || input.meta) || input.alt) return
    const key = input.key.toLowerCase()
    const code = input.code
    if (
      key === '+' ||
      key === '=' ||
      key === '-' ||
      key === '_' ||
      key === '0' ||
      code === 'Equal' ||
      code === 'Minus' ||
      code === 'Digit0' ||
      code === 'NumpadAdd' ||
      code === 'NumpadSubtract' ||
      code === 'Numpad0'
    ) {
      event.preventDefault()
    }
  })

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  const entry = getRendererEntry(initialTheme, initialLocale)
  const allowedEntryOrigin =
    entry.type === 'url'
      ? (() => {
          try {
            return new URL(entry.target).origin
          } catch {
            return null
          }
        })()
      : null

  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (entry.type === 'url' && allowedEntryOrigin) {
      try {
        if (new URL(targetUrl).origin === allowedEntryOrigin) return
      } catch {
        // block malformed URLs
      }
    }
    event.preventDefault()
  })

  const notifyMaximized = (maximized: boolean) => {
    if (!win.isDestroyed()) {
      win.webContents.send('window:on-maximized-change', maximized)
    }
  }
  win.on('maximize', () => notifyMaximized(true))
  win.on('unmaximize', () => notifyMaximized(false))

  const showMainWindow = () => {
    if (isSmokeTest || win.isDestroyed() || win.isVisible()) return
    win.show()
  }

  win.once('ready-to-show', showMainWindow)
  win.webContents.once('did-finish-load', () => {
    setTimeout(showMainWindow, 250)
  })

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null
      // Destroy hidden offscreen windows (e.g. BackgroundAuditService) so Electron never stays
      // alive as a windowless zombie holding the single-instance lock after the user closes UIFlow.
      runtimeHeartbeat?.stopSync()
      void auditService?.stop()
      exporterService?.dispose()
      for (const extraWin of BrowserWindow.getAllWindows()) {
        if (!extraWin.isDestroyed()) {
          extraWin.destroy()
        }
      }
      if (process.platform !== 'darwin') {
        app.quit()
      }
    }
  })

  if (entry.type === 'url') {
    await win.loadURL(entry.target)
  } else {
    await win.loadFile(entry.target)
  }

  if (isSmokeTest) {
    try {
      const smokeDir = process.env.UIFLOW_SMOKE_DIR || ''
      const smokeResult = await win.webContents.executeJavaScript(`
        (async () => {
          await new Promise((r) => setTimeout(r, 300));
          const info = window.uiflow ? await window.uiflow.getAppInfo() : null;
          const settings = window.uiflow ? await window.uiflow.getSettings() : null;
          let projectSummary = null;
          let copyBytes = null;
          let auditSummary = null;
          const targetDir = ${JSON.stringify(smokeDir)};
          if (targetDir && window.uiflow) {
            const proj = await window.uiflow.openProject(targetDir);
            await new Promise((r) => setTimeout(r, 300));
            projectSummary = {
              name: proj.name,
              mode: proj.mode,
              wasInitialized: proj.wasInitialized,
              pageCount: proj.pages.length,
              screenCount: proj.screens.length,
              hasAgentsMd: proj.hasAgentsMd,
              designStatus: proj.designStatus,
            };
            if (${JSON.stringify(process.env.UIFLOW_SMOKE_AUDIT === '1')}) {
              const started = Date.now();
              let report = await window.uiflow.getLintReport();
              while (report.isAuditing && Date.now() - started < 35000) {
                await new Promise((r) => setTimeout(r, 300));
                report = await window.uiflow.getLintReport();
              }
              const firstVersions = proj.screens.length > 0
                ? await window.uiflow.listScreenVersions(proj.screens[0].id)
                : [];
              auditSummary = {
                elapsedMs: Date.now() - started,
                totalScreens: report.totalScreens,
                passedScreens: report.passedScreens,
                errorCount: report.errorCount,
                warningCount: report.warningCount,
                firstScreenVersions: firstVersions.length,
                firstScreenHasThumb: Boolean(firstVersions[0]?.thumbName),
              };
            }
            if (proj.screens.length > 0 && ${JSON.stringify(process.env.UIFLOW_SMOKE_COPY === '1')}) {
              const copied = await window.uiflow.copyScreenPng({ screenId: proj.screens[0].id, scale: 2 });
              copyBytes = copied.bytes;
            }
          }
          const root = document.getElementById('root');
          return {
            hasBridge: Boolean(window.uiflow),
            hasContent: Boolean(root && root.innerText.trim().length > 0),
            theme: document.documentElement.getAttribute('data-theme'),
            lang: document.documentElement.getAttribute('lang'),
            info,
            settings,
            projectSummary,
            auditSummary,
            copyBytes,
          };
        })()
      `)
      console.log('UIFLOW_SMOKE_RESULT=' + JSON.stringify(smokeResult))
      const ok = Boolean(smokeResult?.hasBridge && smokeResult?.hasContent && smokeResult?.settings)
      app.exit(ok ? 0 : 1)
    } catch (error) {
      console.error('UIFLOW_SMOKE_ERROR=', error)
      app.exit(1)
    }
  }

  return win
}

const gotSingleInstanceLock =
  process.env.UIFLOW_SMOKE_TEST === '1' ? true : app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (!mainWindow.isVisible()) mainWindow.show()
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
      return
    }
    if (settingsStoreRef) {
      void settingsStoreRef
        .getSettings()
        .then(async (latestSettings) => {
          if (!mainWindow || mainWindow.isDestroyed()) {
            mainWindow = await createMainWindow(latestSettings.theme, latestSettings.locale)
          }
        })
        .catch(() => {})
    }
  })

  app.whenReady()
    .then(async () => {
      Menu.setApplicationMenu(null)

      const userDataDir =
        process.env.UIFLOW_SMOKE_TEST === '1'
          ? path.join(os.tmpdir(), `uiflow-smoke-userdata-${Date.now()}`)
          : app.getPath('userData')
      const settingsStore = new SettingsStore(userDataDir)
      settingsStoreRef = settingsStore
      const initialSettings = await settingsStore.getSettings()

    workspaceServer = new WorkspaceServer()
    workspaceServer.setAppDistDir(path.join(__dirname, '..', 'dist'))
    await workspaceServer.start()

    watcher = new ProjectWatcher()
    const projectManager = new ProjectManager({
      buildScreenUrl: (rel, id) => workspaceServer!.buildScreenUrl(rel, id),
      getServerBaseUrl: () => workspaceServer!.getBaseUrl(),
      trashItem: createElectronTrashFn(),
      markInternalWrite: (fullPath, ttlMs) => watcher?.markInternalWrite(fullPath, ttlMs),
    })

    const exporter = new ScreenExporter()
    exporterService = exporter
    const htmlPatcher = new HtmlPatchService((fullPath) =>
      watcher?.markInternalWrite(fullPath, 2000),
    )
    const versionHistory = new VersionHistoryService((fullPath) =>
      watcher?.markInternalWrite(fullPath, 2000),
    )
    runtimeHeartbeat = new RuntimeHeartbeat(app.getVersion())
    auditService = new BackgroundAuditService({
      onReportUpdated: (report) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('uiflow:projectEvent', {
            type: 'lint-updated',
            report,
          })
        }
      },
      onScreenPreviewSaved: (screen, previewFullPath, lintErrors) => {
        const root = projectManager.getActiveRootPath()
        if (root) {
          void versionHistory
            .attachThumbnailToLatest(root, screen.id, previewFullPath, lintErrors)
            .catch(() => {})
        }
      },
    })

    registerIpcHandlers({
      settingsStore,
      workspaceServer,
      projectManager,
      watcher,
      exporter,
      htmlPatcher,
      runtimeHeartbeat,
      auditService,
      versionHistory,
      getMainWindow: () => mainWindow,
    })

    mainWindow = await createMainWindow(initialSettings.theme, initialSettings.locale)

    app.on('activate', async () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        const latestSettings = await settingsStore.getSettings()
        mainWindow = await createMainWindow(latestSettings.theme, latestSettings.locale)
      }
    })
  })
    .catch((error) => {
      console.error('[UIFlow] Fatal startup error:', error)
      app.exit(1)
    })

  app.on('before-quit', () => {
    runtimeHeartbeat?.stopSync()
    void auditService?.stop()
    exporterService?.dispose()
    void watcher?.stop()
    void workspaceServer?.stop()
    for (const extraWin of BrowserWindow.getAllWindows()) {
      if (extraWin !== mainWindow && !extraWin.isDestroyed()) {
        extraWin.destroy()
      }
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
