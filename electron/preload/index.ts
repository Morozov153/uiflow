import { contextBridge, ipcRenderer, webUtils } from 'electron'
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
  UiflowApi,
  UndoRedoResult,
  WatcherEvent,
} from '../../src/shared/types'

const api: UiflowApi = {
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke('app:getInfo'),
  setWindowTheme: (theme: ThemeMode): Promise<void> =>
    ipcRenderer.invoke('app:setWindowTheme', theme),
  windowMinimize: (): Promise<void> => ipcRenderer.invoke('window:minimize'),
  windowToggleMaximize: (): Promise<boolean> => ipcRenderer.invoke('window:toggle-maximize'),
  windowClose: (): Promise<void> => ipcRenderer.invoke('window:close'),
  windowGetMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:get-maximized'),
  onWindowMaximizedChange: (listener: (maximized: boolean) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, maximized: boolean) => {
      listener(Boolean(maximized))
    }
    ipcRenderer.on('window:on-maximized-change', handler)
    return () => {
      ipcRenderer.removeListener('window:on-maximized-change', handler)
    }
  },
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:update', patch),
  getRecentProjects: (): Promise<RecentProject[]> => ipcRenderer.invoke('recent:get'),
  removeRecentProject: (projectPath: string): Promise<RecentProject[]> =>
    ipcRenderer.invoke('recent:remove', projectPath),
  togglePinRecentProject: (projectPath: string): Promise<RecentProject[]> =>
    ipcRenderer.invoke('recent:togglePin', projectPath),
  reorderRecentProjects: (orderedPaths: string[]): Promise<RecentProject[]> =>
    ipcRenderer.invoke('recent:reorder', orderedPaths),
  readProjectCardMeta: (folderPath: string): Promise<ProjectCardMeta> =>
    ipcRenderer.invoke('project:readCardMeta', folderPath),
  updateRecentProject: (
    oldFolderPath: string,
    options: CreateProjectOptions,
  ): Promise<RecentProject[]> =>
    ipcRenderer.invoke('project:updateRecent', oldFolderPath, options),
  pickProjectFolder: (): Promise<string | null> => ipcRenderer.invoke('project:pickFolder'),
  getPathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file) || ''
    } catch {
      return ''
    }
  },
  resolveDroppedDirectories: (paths: string[]): Promise<string[]> =>
    ipcRenderer.invoke('fs:resolveDroppedDirectories', paths),
  openProject: (folderPath: string): Promise<ProjectState> =>
    ipcRenderer.invoke('project:open', folderPath),
  createProject: (options: CreateProjectOptions): Promise<ProjectState> =>
    ipcRenderer.invoke('project:create', options),
  updateProjectMeta: (patch: ProjectMetaPatch): Promise<ProjectState> =>
    ipcRenderer.invoke('project:updateMeta', patch),
  getActiveProject: (): Promise<ProjectState | null> => ipcRenderer.invoke('project:getActive'),
  closeProject: (): Promise<void> => ipcRenderer.invoke('project:close'),
  createPage: (name: string): Promise<ProjectState> => ipcRenderer.invoke('page:create', name),
  renamePage: (slug: string, newName: string): Promise<ProjectState> =>
    ipcRenderer.invoke('page:rename', slug, newName),
  deletePage: (slug: string): Promise<ProjectState> => ipcRenderer.invoke('page:delete', slug),
  duplicateScreen: (screenId: string): Promise<ProjectState> =>
    ipcRenderer.invoke('screen:duplicate', screenId),
  deleteScreens: (screenIds: string[]): Promise<ProjectState> =>
    ipcRenderer.invoke('screen:delete', screenIds),
  saveLayout: (layout: LayoutMap): Promise<void> => ipcRenderer.invoke('layout:save', layout),
  readProjectDocs: (): Promise<ProjectDocsSnapshot> => ipcRenderer.invoke('project:readDocs'),
  readProjectTokens: (): Promise<CssTokenSwatch[]> => ipcRenderer.invoke('project:readTokens'),
  regenerateAgentsMd: (locale?: Locale): Promise<ProjectState> =>
    ipcRenderer.invoke('agents:regenerate', locale),
  copyText: (text: string): Promise<void> => ipcRenderer.invoke('clipboard:writeText', text),
  copyScreenPng: (options: {
    screenId: string
    scale?: ExportScale
    clip?: LayerRect | null
  }): Promise<{ bytes: number }> => ipcRenderer.invoke('export:copyPng', options),
  exportSingle: (options: ExportSingleOptions): Promise<ExportResult> =>
    ipcRenderer.invoke('export:single', options),
  exportBatch: (options: ExportBatchOptions): Promise<ExportResult> =>
    ipcRenderer.invoke('export:batch', options),
  exportZip: (options: ExportZipOptions): Promise<ExportResult> =>
    ipcRenderer.invoke('export:zip', options),
  cancelExport: (): Promise<void> => ipcRenderer.invoke('export:cancel'),
  onExportProgress: (listener: (progress: ExportProgressEvent) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: ExportProgressEvent) => {
      listener(payload)
    }
    ipcRenderer.on('uiflow:exportProgress', handler)
    return () => {
      ipcRenderer.removeListener('uiflow:exportProgress', handler)
    }
  },
  patchElement: (
    screenId: string,
    nodePath: string,
    patch: ElementPatchPayload,
  ): Promise<PatchElementResult> =>
    ipcRenderer.invoke('editor:patchElement', screenId, nodePath, patch),
  undoScreenEdit: (screenId: string): Promise<UndoRedoResult> =>
    ipcRenderer.invoke('editor:undo', screenId),
  redoScreenEdit: (screenId: string): Promise<UndoRedoResult> =>
    ipcRenderer.invoke('editor:redo', screenId),
  getScreenHistory: (screenId: string): Promise<EditorHistoryStatus> =>
    ipcRenderer.invoke('editor:historyStatus', screenId),
  getLintReport: (): Promise<ProjectLintReport> => ipcRenderer.invoke('lint:getReport'),
  runScreenAudit: (screenId: string): Promise<ProjectLintReport> =>
    ipcRenderer.invoke('lint:runScreen', screenId),
  runAllAudits: (): Promise<ProjectLintReport> => ipcRenderer.invoke('lint:runAll'),
  listScreenVersions: (screenId: string): Promise<ScreenVersionEntry[]> =>
    ipcRenderer.invoke('history:list', screenId),
  restoreScreenVersion: (screenId: string, version: number): Promise<ScreenVersionEntry[]> =>
    ipcRenderer.invoke('history:restore', screenId, version),
  onProjectEvent: (listener: (event: WatcherEvent) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: WatcherEvent) => {
      listener(payload)
    }
    ipcRenderer.on('uiflow:projectEvent', handler)
    return () => {
      ipcRenderer.removeListener('uiflow:projectEvent', handler)
    }
  },
}

contextBridge.exposeInMainWorld('uiflow', api)
