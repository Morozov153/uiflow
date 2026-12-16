export type Locale = 'ru' | 'en'
export type ThemeMode = 'light' | 'dark'
export type SelectionStyle = 'windows' | 'figma'
export type ExportScale = 1 | 2 | 3
export type HistoryLimit = 10 | 20 | 50
export type DeviceType = 'desktop' | 'mobile' | 'tablet'
export type ProjectMode = 'pages' | 'screens-legacy' | 'root-legacy'
export type DesignStatus = 'ready' | 'not-configured' | 'missing'
export type DesignSourceMode = 'scratch' | 'existing'

export interface AppSettings {
  locale: Locale
  theme: ThemeMode
  selectionStyle: SelectionStyle
  defaultExportScale: ExportScale
  enableDesignLinter: boolean
  enableAutoPreviews: boolean
  historyLimitPerScreen: HistoryLimit
}

export interface AppInfo {
  name: string
  version: string
  platform: NodeJS.Platform
  electronVersion: string
  isDev: boolean
}

export interface RecentProjectPreview {
  label: string
  dataUrl: string
}

export interface RecentProject {
  path: string
  name: string
  lastOpenedAt: string
  pinned?: boolean
  missing?: boolean
  pageCount?: number
  screenCount?: number
  previews?: RecentProjectPreview[]
}

export interface ProjectCardMeta {
  name: string
  folderPath: string
  designSourceMode: DesignSourceMode
  sourceFolders: string[]
  referenceFolders: string[]
}

export interface PageConfigEntry {
  slug: string
  name: string
}

export interface ProjectConfig {
  schemaVersion: 1
  pages: PageConfigEntry[]
  name?: string
  designSourceMode?: DesignSourceMode
  sourceFolders?: string[]
  referenceFolders?: string[]
  aiReplyLanguage?: string
}

export interface CreateProjectOptions {
  name: string
  folderPath: string
  designSourceMode: DesignSourceMode
  sourceFolders: string[]
  referenceFolders: string[]
}

export interface ProjectMetaPatch {
  name?: string
  designSourceMode?: DesignSourceMode
  sourceFolders?: string[]
  referenceFolders?: string[]
  aiReplyLanguage?: string
}

export interface PageInfo {
  slug: string
  name: string
  folderRelativePath: string
  screenCount: number
}

export interface ScreenInfo {
  id: string
  pageSlug: string
  fileName: string
  relativePath: string
  title: string
  width: number
  height: number
  device: DeviceType
  url: string
  updatedAt: number
}

export interface ArtboardPosition {
  x: number
  y: number
}

export type LayoutMap = Record<string, ArtboardPosition>

export interface LayerRect {
  x: number
  y: number
  width: number
  height: number
}

export interface LayerNode {
  path: string
  tag: string
  label: string
  explicit: boolean
  visible: boolean
  fromInclude?: string
  rect: LayerRect
  textPreview?: string
  children: LayerNode[]
}

export interface SelectedLayerRef {
  screenId: string
  path: string
  label: string
  tag: string
  fromInclude?: string
  rect: LayerRect
  visible: boolean
}

export type SingleExportFormat = 'png' | 'jpg' | 'pdf' | 'svg' | 'html'

export interface ExportSingleOptions {
  screenId: string
  format: SingleExportFormat
  scale?: ExportScale
  clip?: LayerRect | null
  layerLabel?: string
}

export interface ExportBatchOptions {
  screenIds: string[]
  format: SingleExportFormat
  scale?: ExportScale
}

export interface ExportZipOptions {
  screenIds: string[]
  includePng: boolean
  pngScale: ExportScale
  includeHtml: boolean
  includeSvg: boolean
  includeHandoffMd: boolean
}

export interface ExportResult {
  canceled?: boolean
  filePath?: string
  bytes?: number
  count?: number
}

export interface ProjectDocsSnapshot {
  agentsMd: string | null
  designMd: string | null
  componentsIndexMd: string | null
  lintReportMd: string | null
  agentsModifiedManually: boolean
}

export interface CssTokenSwatch {
  source: string
  name: string
  value: string
  kind: 'color' | 'font' | 'other'
}

export interface ElementComputedStyles {
  path: string
  tag: string
  label: string
  fromInclude?: string
  rect: LayerRect
  visible: boolean
  textContent: string
  isTextEditable: boolean
  fontFamily: string
  fontSize: string
  fontWeight: string
  lineHeight: string
  textAlign: string
  color: string
  backgroundColor: string
  borderRadius: string
  borderWidth: string
  borderColor: string
  padding: string
  gap: string
  opacity: string
  display: string
  parentDisplay: string
  siblingIndex: number
  siblingCount: number
  canReorder: boolean
}

export interface ElementPatchPayload {
  text?: string
  styles?: Record<string, string>
  visible?: boolean
  deleted?: boolean
  reorderDirection?: 'up' | 'down'
  reorderToIndex?: number
}

export interface EditorHistoryStatus {
  canUndo: boolean
  canRedo: boolean
}

export interface PatchElementResult {
  changed: boolean
  nextPath: string | null
  history: EditorHistoryStatus
}

export interface UndoRedoResult {
  applied: boolean
  history: EditorHistoryStatus
}

export type LintSeverity = 'error' | 'warning'
export type LintRuleId =
  | 'token-color'
  | 'token-font'
  | 'overflow-clip'
  | 'text-overlap'
  | 'contrast-wcag'
  | 'broken-assets'
  | 'anti-slop'
  | 'contract-meta'

export interface LintIssue {
  rule: LintRuleId
  severity: LintSeverity
  message: string
  nodePath?: string
  elementTag?: string
  elementLabel?: string
  rect?: LayerRect
  suggestion?: string
}

export interface ScreenLintResult {
  screenId: string
  relativePath: string
  title: string
  errors: number
  warnings: number
  issues: LintIssue[]
  previewRelativePath?: string
  auditedAt: number
}

export interface ProjectLintReport {
  updatedAt: string
  totalScreens: number
  passedScreens: number
  errorCount: number
  warningCount: number
  isAuditing: boolean
  byScreen: Record<string, ScreenLintResult>
}

export type VersionSource = 'initial' | 'ai' | 'editor' | 'restore'

export interface ScreenVersionEntry {
  version: number
  fileName: string
  thumbName?: string
  hash: string
  createdAt: string
  source: VersionSource
  lintErrors?: number
  thumbUrl?: string
  htmlUrl?: string
}

export interface ProjectState {
  rootPath: string
  name: string
  mode: ProjectMode
  wasInitialized: boolean
  hasAgentsMd: boolean
  hasDesignMd: boolean
  designStatus: DesignStatus
  designSourceMode?: DesignSourceMode
  sourceFolders?: string[]
  referenceFolders?: string[]
  aiReplyLanguage?: string
  pages: PageInfo[]
  screens: ScreenInfo[]
  layout: LayoutMap
  serverBaseUrl: string
}

export type ExportProgressPhase = 'rendering' | 'packaging' | 'done' | 'canceled'

export interface ExportProgressEvent {
  kind: 'zip' | 'single' | 'copy' | 'batch'
  phase: ExportProgressPhase
  current: number
  total: number
  screenTitle?: string
  cached?: boolean
}

export type WatcherEvent =
  | {
      type: 'screen-changed'
      relativePath: string
      screenId?: string
      updatedAt: number
    }
  | {
      type: 'project-changed'
      reason: 'screens' | 'pages' | 'assets' | 'components' | 'docs'
      project: ProjectState
    }
  | {
      type: 'lint-updated'
      report: ProjectLintReport
    }

export interface UiflowApi {
  getAppInfo: () => Promise<AppInfo>
  setWindowTheme: (theme: ThemeMode) => Promise<void>
  windowMinimize: () => Promise<void>
  windowToggleMaximize: () => Promise<boolean>
  windowClose: () => Promise<void>
  windowGetMaximized: () => Promise<boolean>
  onWindowMaximizedChange: (listener: (maximized: boolean) => void) => () => void
  getSettings: () => Promise<AppSettings>
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>
  getRecentProjects: () => Promise<RecentProject[]>
  removeRecentProject: (projectPath: string) => Promise<RecentProject[]>
  togglePinRecentProject: (projectPath: string) => Promise<RecentProject[]>
  reorderRecentProjects: (orderedPaths: string[]) => Promise<RecentProject[]>
  readProjectCardMeta: (folderPath: string) => Promise<ProjectCardMeta>
  updateRecentProject: (
    oldFolderPath: string,
    options: CreateProjectOptions,
  ) => Promise<RecentProject[]>
  pickProjectFolder: () => Promise<string | null>
  getPathForFile: (file: File) => string
  resolveDroppedDirectories: (paths: string[]) => Promise<string[]>
  openProject: (folderPath: string) => Promise<ProjectState>
  createProject: (options: CreateProjectOptions) => Promise<ProjectState>
  updateProjectMeta: (patch: ProjectMetaPatch) => Promise<ProjectState>
  getActiveProject: () => Promise<ProjectState | null>
  closeProject: () => Promise<void>
  createPage: (name: string) => Promise<ProjectState>
  renamePage: (slug: string, newName: string) => Promise<ProjectState>
  deletePage: (slug: string) => Promise<ProjectState>
  duplicateScreen: (screenId: string) => Promise<ProjectState>
  deleteScreens: (screenIds: string[]) => Promise<ProjectState>
  saveLayout: (layout: LayoutMap) => Promise<void>
  readProjectDocs: () => Promise<ProjectDocsSnapshot>
  readProjectTokens: () => Promise<CssTokenSwatch[]>
  regenerateAgentsMd: (locale?: Locale) => Promise<ProjectState>
  copyText: (text: string) => Promise<void>
  copyScreenPng: (options: {
    screenId: string
    scale?: ExportScale
    clip?: LayerRect | null
  }) => Promise<{ bytes: number }>
  exportSingle: (options: ExportSingleOptions) => Promise<ExportResult>
  exportBatch: (options: ExportBatchOptions) => Promise<ExportResult>
  exportZip: (options: ExportZipOptions) => Promise<ExportResult>
  cancelExport: () => Promise<void>
  onExportProgress: (listener: (progress: ExportProgressEvent) => void) => () => void
  patchElement: (
    screenId: string,
    nodePath: string,
    patch: ElementPatchPayload,
  ) => Promise<PatchElementResult>
  undoScreenEdit: (screenId: string) => Promise<UndoRedoResult>
  redoScreenEdit: (screenId: string) => Promise<UndoRedoResult>
  getScreenHistory: (screenId: string) => Promise<EditorHistoryStatus>
  getLintReport: () => Promise<ProjectLintReport>
  runScreenAudit: (screenId: string) => Promise<ProjectLintReport>
  runAllAudits: () => Promise<ProjectLintReport>
  listScreenVersions: (screenId: string) => Promise<ScreenVersionEntry[]>
  restoreScreenVersion: (screenId: string, version: number) => Promise<ScreenVersionEntry[]>
  onProjectEvent: (listener: (event: WatcherEvent) => void) => () => void
}

declare global {
  interface Window {
    uiflow?: UiflowApi
  }
}
