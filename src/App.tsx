import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { InfiniteCanvas, type CanvasFocusRequest } from './components/Canvas/InfiniteCanvas'
import { VersionHistoryModal } from './components/History/VersionHistoryModal'
import {
  AppLogoIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  ExpandDownIcon,
  FolderOpenIcon,
  GearIcon,
  Grid2x2Icon,
  MoonIcon,
  PinIcon,
  PlusIcon,
  RedoIcon,
  SparkleIcon,
  SunIcon,
  UndoIcon,
} from './components/Icons'
import { PropertyInspector } from './components/Inspector/PropertyInspector'
import { AgentGuideModal, type AgentGuideTab } from './components/Modals/AgentGuideModal'
import { CreateProjectModal } from './components/Modals/CreateProjectModal'
import { ExportZipModal } from './components/Modals/ExportZipModal'
import { SettingsModal } from './components/Modals/SettingsModal'
import { PrototypePreview } from './components/Preview/PrototypePreview'
import { Sidebar } from './components/Sidebar/Sidebar'
import { SlidingSegmentedControl } from './components/SlidingSegmentedControl'
import { SplashScreen } from './components/SplashScreen'
import { WindowControls } from './components/TopBar/WindowControls'
import { WelcomeScreen } from './components/WelcomeScreen'
import { I18nProvider, useI18n } from './i18n'
import type {
  AppSettings,
  CreateProjectOptions,
  CssTokenSwatch,
  EditorHistoryStatus,
  ElementComputedStyles,
  ElementPatchPayload,
  ExportProgressEvent,
  ExportScale,
  ExportZipOptions,
  HistoryLimit,
  LayerNode,
  LayoutMap,
  LintIssue,
  Locale,
  ProjectCardMeta,
  ProjectLintReport,
  ProjectState,
  RecentProject,
  SelectedLayerRef,
  SelectionStyle,
  SingleExportFormat,
  ThemeMode,
} from './shared/types'

const STORAGE_THEME_KEY = 'uiflow.theme'
const STORAGE_LOCALE_KEY = 'uiflow.locale'

function readStoredTheme(): ThemeMode {
  try {
    const param = new URLSearchParams(window.location.search).get('theme')
    if (param === 'light' || param === 'dark') return param
    return window.localStorage.getItem(STORAGE_THEME_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

function readStoredLocale(): Locale {
  try {
    const param = new URLSearchParams(window.location.search).get('locale')
    if (param === 'ru' || param === 'en') return param
    return window.localStorage.getItem(STORAGE_LOCALE_KEY) === 'en' ? 'en' : 'ru'
  } catch {
    return 'ru'
  }
}

function findLayerByPath(nodes: LayerNode[], targetPath: string): LayerNode | null {
  for (const node of nodes) {
    if (node.path === targetPath) return node
    const nested = findLayerByPath(node.children, targetPath)
    if (nested) return nested
  }
  return null
}

function AppShell() {
  const { locale, setLocale, t } = useI18n()
  const [theme, setThemeState] = useState<ThemeMode>(readStoredTheme)
  const [selectionStyle, setSelectionStyle] = useState<SelectionStyle>('windows')
  const [defaultExportScale, setDefaultExportScale] = useState<ExportScale>(2)
  const [enableDesignLinter, setEnableDesignLinter] = useState(true)
  const [enableAutoPreviews, setEnableAutoPreviews] = useState(true)
  const [historyLimitPerScreen, setHistoryLimitPerScreen] = useState<HistoryLimit>(20)
  const [appReady, setAppReady] = useState(false)
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>([])
  const [project, setProject] = useState<ProjectState | null>(null)
  const [lintReport, setLintReport] = useState<ProjectLintReport | null>(null)
  const [activePageSlug, setActivePageSlug] = useState<string>('')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [inspectorOpen, setInspectorOpen] = useState(true)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [selectedLayer, setSelectedLayer] = useState<SelectedLayerRef | null>(null)
  const [selectedLayerStyles, setSelectedLayerStyles] = useState<ElementComputedStyles | null>(null)
  const [hoveredLayer, setHoveredLayer] = useState<SelectedLayerRef | null>(null)
  const [inlineEditingScreenId, setInlineEditingScreenId] = useState<string | null>(null)
  const [historyStatus, setHistoryStatus] = useState<EditorHistoryStatus>({
    canUndo: false,
    canRedo: false,
  })
  const [projectTokens, setProjectTokens] = useState<CssTokenSwatch[]>([])
  const [layersByScreen, setLayersByScreen] = useState<Record<string, LayerNode[]>>({})
  const [focusRequest, setFocusRequest] = useState<CanvasFocusRequest | null>(null)
  const [previewScreenId, setPreviewScreenId] = useState<string | null>(null)
  const [historyScreenId, setHistoryScreenId] = useState<string | null>(null)
  const [showExportZipModal, setShowExportZipModal] = useState(false)
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [projectMenuOpen, setProjectMenuOpen] = useState(false)
  const [createProjectModalMode, setCreateProjectModalMode] = useState<
    'create' | 'edit' | 'edit-card' | null
  >(null)
  const [editingCardMeta, setEditingCardMeta] = useState<ProjectCardMeta | null>(null)
  const [agentGuideTab, setAgentGuideTab] = useState<AgentGuideTab | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState<ExportProgressEvent | null>(null)
  const [toast, setToast] = useState<{ message: string; kind: 'info' | 'error' } | null>(null)
  const [dismissedInitBanner, setDismissedInitBanner] = useState(false)
  const [isOpening, setIsOpening] = useState(false)
  const [isMutating, setIsMutating] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const layoutSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const iframeMapRef = useRef<Map<string, HTMLIFrameElement>>(new Map())
  const pendingInlineEditReqRef = useRef<number | null>(null)
  const projectMenuRef = useRef<HTMLDivElement | null>(null)

  const showToast = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    setToast({ message, kind })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null
      setToast(null)
    }, 3000)
  }, [])

  const postToIframe = useCallback((screenId: string, payload: Record<string, unknown>) => {
    const iframe = iframeMapRef.current.get(screenId)
    if (!iframe?.contentWindow) return
    let targetOrigin = '*'
    try {
      if (iframe.src) {
        const parsed = new URL(iframe.src)
        if (parsed.origin && parsed.origin !== 'null') {
          targetOrigin = parsed.origin
        }
      }
    } catch {
      // fallback to '*'
    }
    iframe.contentWindow.postMessage({ target: 'uiflow-bridge', ...payload }, targetOrigin)
  }, [])

  const handleRegisterIframe = useCallback(
    (screenId: string, iframe: HTMLIFrameElement | null) => {
      if (iframe) {
        iframeMapRef.current.set(screenId, iframe)
      } else {
        iframeMapRef.current.delete(screenId)
      }
    },
    [],
  )

  const themeSwitchRafRef = useRef<number>(0)

  const applyTheme = useCallback((nextTheme: ThemeMode) => {
    const root = document.documentElement
    if (themeSwitchRafRef.current) {
      cancelAnimationFrame(themeSwitchRafRef.current)
      themeSwitchRafRef.current = 0
    }
    root.classList.add('is-theme-switching')
    root.setAttribute('data-theme', nextTheme)
    void root.offsetWidth
    setThemeState(nextTheme)
    themeSwitchRafRef.current = requestAnimationFrame(() => {
      themeSwitchRafRef.current = requestAnimationFrame(() => {
        themeSwitchRafRef.current = 0
        root.classList.remove('is-theme-switching')
      })
    })
    try {
      window.localStorage.setItem(STORAGE_THEME_KEY, nextTheme)
    } catch {
      // ignore storage errors
    }
    void window.uiflow?.updateSettings({ theme: nextTheme })
  }, [])

  useEffect(() => {
    return () => {
      if (themeSwitchRafRef.current) {
        cancelAnimationFrame(themeSwitchRafRef.current)
        themeSwitchRafRef.current = 0
      }
      document.documentElement.classList.remove('is-theme-switching')
    }
  }, [])

  const applyLocale = useCallback(
    (nextLocale: Locale) => {
      setLocale(nextLocale)
      try {
        window.localStorage.setItem(STORAGE_LOCALE_KEY, nextLocale)
      } catch {
        // ignore storage errors
      }
      void window.uiflow?.updateSettings({ locale: nextLocale })
    },
    [setLocale],
  )

  const handleUpdateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      if (patch.theme) applyTheme(patch.theme)
      if (patch.locale) applyLocale(patch.locale)
      if (patch.selectionStyle) setSelectionStyle(patch.selectionStyle)
      if (patch.defaultExportScale) setDefaultExportScale(patch.defaultExportScale)
      if (typeof patch.enableDesignLinter === 'boolean') {
        setEnableDesignLinter(patch.enableDesignLinter)
      }
      if (typeof patch.enableAutoPreviews === 'boolean') {
        setEnableAutoPreviews(patch.enableAutoPreviews)
      }
      if (patch.historyLimitPerScreen) {
        setHistoryLimitPerScreen(patch.historyLimitPerScreen)
      }
      if (
        patch.selectionStyle ||
        patch.defaultExportScale ||
        typeof patch.enableDesignLinter === 'boolean' ||
        typeof patch.enableAutoPreviews === 'boolean' ||
        patch.historyLimitPerScreen
      ) {
        const api = window.uiflow
        if (api) {
          void api
            .updateSettings(patch)
            .then((updated) => {
              setSelectionStyle(updated.selectionStyle)
              setDefaultExportScale(updated.defaultExportScale)
              setEnableDesignLinter(updated.enableDesignLinter)
              setEnableAutoPreviews(updated.enableAutoPreviews)
              setHistoryLimitPerScreen(updated.historyLimitPerScreen)
              if (patch.enableDesignLinter === true && updated.enableDesignLinter) {
                void api.getLintReport().then(setLintReport).catch(() => {})
              }
            })
            .catch(() => {})
        }
      }
    },
    [applyLocale, applyTheme],
  )

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  // Pause shell CSS transitions during active OS window drag-resize so frames repaint in <2ms without edge flashes
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const handleResize = () => {
      document.documentElement.classList.add('is-window-resizing')
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        document.documentElement.classList.remove('is-window-resizing')
      }, 150)
    }
    window.addEventListener('resize', handleResize, { passive: true })
    return () => {
      window.removeEventListener('resize', handleResize)
      if (timer) clearTimeout(timer)
      document.documentElement.classList.remove('is-window-resizing')
    }
  }, [])

  useEffect(() => {
    return () => {
      if (layoutSaveTimerRef.current) clearTimeout(layoutSaveTimerRef.current)
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  // Ctrl+\ shortcut to toggle sidebar
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.code === 'Backslash') {
        event.preventDefault()
        setSidebarOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Close topbar project dropdown on outside click or Escape
  useEffect(() => {
    if (!projectMenuOpen) return
    const handleMouseDown = (event: MouseEvent) => {
      if (projectMenuRef.current && !projectMenuRef.current.contains(event.target as Node)) {
        setProjectMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProjectMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [projectMenuOpen])

  // Listen to uiflow-bridge.js messages from artboard iframes
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data
      if (!data || data.source !== 'uiflow-bridge' || typeof data.screenId !== 'string') {
        return
      }
      const screenId = data.screenId
      const expectedIframe = iframeMapRef.current.get(screenId)
      if (!expectedIframe || event.source !== expectedIframe.contentWindow) {
        return
      }

      if (data.type === 'ready') {
        postToIframe(screenId, { type: 'get-layers' })
      } else if (data.type === 'layers' && Array.isArray(data.layers)) {
        const nextTree = data.layers as LayerNode[]
        setLayersByScreen((prev) => ({ ...prev, [screenId]: nextTree }))
        setSelectedLayer((prev) => {
          if (!prev || prev.screenId !== screenId) return prev
          const updated = findLayerByPath(nextTree, prev.path)
          if (!updated) return prev
          return {
            ...prev,
            label: updated.label,
            rect: updated.rect,
            visible: updated.visible,
          }
        })
      } else if (data.type === 'hit-result') {
        if (data.layer) {
          const hit = data.layer as SelectedLayerRef
          setSelectedLayer(hit)
          setSelectedIds([hit.screenId])
          setInspectorOpen(true)
          postToIframe(hit.screenId, { type: 'get-element-styles', path: hit.path })
          if (pendingInlineEditReqRef.current === data.requestId) {
            pendingInlineEditReqRef.current = null
            if (!hit.fromInclude) {
              setInlineEditingScreenId(hit.screenId)
              postToIframe(hit.screenId, { type: 'start-inline-edit', path: hit.path })
            }
          }
        }
      } else if (data.type === 'element-styles' && data.styles) {
        const nextStyles = data.styles as ElementComputedStyles
        setSelectedLayerStyles(nextStyles)
        setSelectedLayer((prev) =>
          prev && prev.screenId === screenId
            ? {
                ...prev,
                path: nextStyles.path,
                label: nextStyles.label,
                tag: nextStyles.tag,
                rect: nextStyles.rect,
                visible: nextStyles.visible,
              }
            : prev,
        )
      } else if (data.type === 'inline-edit-commit') {
        setInlineEditingScreenId(null)
        if (data.styles) {
          setSelectedLayerStyles(data.styles as ElementComputedStyles)
        }
        if (typeof data.path === 'string' && typeof data.text === 'string' && window.uiflow) {
          void window.uiflow
            .patchElement(screenId, data.path, { text: data.text })
            .then((res) => setHistoryStatus(res.history))
            .catch(() => {})
        }
      } else if (data.type === 'inline-edit-cancel') {
        setInlineEditingScreenId(null)
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [postToIframe])

  useEffect(() => {
    let active = true
    const api = window.uiflow
    if (!api) {
      setAppReady(true)
      return
    }

    Promise.all([
      api.getSettings(),
      api.getRecentProjects(),
      api.getActiveProject(),
    ])
      .then(([settings, recents, existingProject]) => {
        if (!active) return
        setThemeState(settings.theme)
        setSelectionStyle(settings.selectionStyle)
        setDefaultExportScale(settings.defaultExportScale)
        setEnableDesignLinter(settings.enableDesignLinter)
        setEnableAutoPreviews(settings.enableAutoPreviews)
        setHistoryLimitPerScreen(settings.historyLimitPerScreen)
        document.documentElement.setAttribute('data-theme', settings.theme)
        setLocale(settings.locale)
        setRecentProjects(recents)
        if (existingProject) {
          setProject(existingProject)
          setActivePageSlug(existingProject.pages[0]?.slug ?? '')
          void api.readProjectTokens().then((toks) => {
            if (active) setProjectTokens(toks)
          })
          void api.getLintReport().then((report) => {
            if (active) setLintReport(report)
          })
        }
        setAppReady(true)
      })
      .catch(() => {
        if (active) setAppReady(true)
      })

    const unsubscribe = api.onProjectEvent((event) => {
      if (!active) return
      if (event.type === 'project-changed') {
        setProject(event.project)
        if (event.reason === 'assets' || event.reason === 'components') {
          void api.readProjectTokens().then((toks) => {
            if (active) setProjectTokens(toks)
          })
        }
        setActivePageSlug((prev) =>
          event.project.pages.some((p) => p.slug === prev)
            ? prev
            : (event.project.pages[0]?.slug ?? ''),
        )
        const existingScreenIds = new Set(event.project.screens.map((s) => s.id))
        setSelectedIds((prev) => prev.filter((id) => existingScreenIds.has(id)))
        setSelectedLayer((prev) =>
          prev && existingScreenIds.has(prev.screenId) ? prev : null,
        )
      } else if (event.type === 'screen-changed') {
        setProject((prev) => {
          if (!prev) return prev
          return {
            ...prev,
            screens: prev.screens.map((screen) =>
              screen.id === event.screenId
                ? { ...screen, updatedAt: event.updatedAt }
                : screen,
            ),
          }
        })
        setHistoryStatus({ canUndo: false, canRedo: false })
      } else if (event.type === 'lint-updated') {
        setLintReport(event.report)
      }
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [setLocale])

  useEffect(() => {
    const api = window.uiflow
    if (!api) return
    return api.onExportProgress((progress) => {
      if (progress.phase === 'done' || progress.phase === 'canceled') {
        setExportProgress(null)
        if (progress.phase === 'canceled') {
          showToast(t('export.canceled'))
        }
      } else {
        setExportProgress(progress)
      }
    })
  }, [showToast, t])

  const openFolderByPath = useCallback(
    async (folderPath: string) => {
      const api = window.uiflow
      if (!api || isOpening) return
      setIsOpening(true)
      setErrorMessage(null)
      try {
        const opened = await api.openProject(folderPath)
        setProject(opened)
        setActivePageSlug(opened.pages[0]?.slug ?? '')
        setSelectedIds([])
        setSelectedLayer(null)
        setSelectedLayerStyles(null)
        setHoveredLayer(null)
        setInlineEditingScreenId(null)
        setLayersByScreen({})
        setDismissedInitBanner(false)
        const [updatedRecents, tokens, report] = await Promise.all([
          api.getRecentProjects(),
          api.readProjectTokens(),
          api.getLintReport(),
        ])
        setRecentProjects(updatedRecents)
        setProjectTokens(tokens)
        setLintReport(report)
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err)
        const missingMatch = raw.match(/UIFLOW_FOLDER_NOT_FOUND:(.+)$/)
        if (missingMatch) {
          setErrorMessage(t('welcome.errorFolderMissing', { path: missingMatch[1].trim() }))
        } else {
          setErrorMessage(t('welcome.errorOpen', { message: raw }))
        }
      } finally {
        setIsOpening(false)
      }
    },
    [isOpening, t],
  )

  const handlePickFolder = useCallback(async () => {
    const api = window.uiflow
    if (!api || isOpening) return
    const selected = await api.pickProjectFolder()
    if (!selected) return
    await openFolderByPath(selected)
  }, [isOpening, openFolderByPath])

  const handleRemoveRecent = useCallback(async (projectPath: string) => {
    const api = window.uiflow
    if (!api) return
    const updated = await api.removeRecentProject(projectPath)
    setRecentProjects(updated)
  }, [])

  const handleTogglePinRecent = useCallback(async (projectPath: string) => {
    const api = window.uiflow
    if (!api) return
    const updated = await api.togglePinRecentProject(projectPath)
    setRecentProjects(updated)
  }, [])

  const handleReorderRecent = useCallback(async (orderedPaths: string[]) => {
    const api = window.uiflow
    if (!api || orderedPaths.length === 0) return
    const orderIndex = new Map<string, number>()
    orderedPaths.forEach((p, idx) => {
      const key = p.toLowerCase()
      if (!orderIndex.has(key)) orderIndex.set(key, idx)
    })
    setRecentProjects((prev) => {
      const sortGroup = (group: RecentProject[]) =>
        group
          .map((item, originalIdx) => ({
            item,
            originalIdx,
            desiredIdx: orderIndex.get(item.path.toLowerCase()) ?? Number.MAX_SAFE_INTEGER,
          }))
          .sort((a, b) =>
            a.desiredIdx !== b.desiredIdx ? a.desiredIdx - b.desiredIdx : a.originalIdx - b.originalIdx,
          )
          .map((entry) => entry.item)
      const pinned = prev.filter((item) => Boolean(item.pinned))
      const unpinned = prev.filter((item) => !item.pinned)
      return [...sortGroup(pinned), ...sortGroup(unpinned)]
    })
    try {
      const updated = await api.reorderRecentProjects(orderedPaths)
      setRecentProjects(updated)
    } catch {
      const fallback = await api.getRecentProjects().catch(() => null)
      if (fallback) setRecentProjects(fallback)
    }
  }, [])

  const handleEditRecent = useCallback(
    async (projectPath: string) => {
      const api = window.uiflow
      if (!api || isOpening) return
      try {
        const meta = await api.readProjectCardMeta(projectPath)
        setEditingCardMeta(meta)
        setCreateProjectModalMode('edit-card')
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        showToast(message, 'error')
      }
    },
    [isOpening, showToast],
  )

  const handleCloseProject = useCallback(async () => {
    const api = window.uiflow
    if (!api) return
    await api.closeProject()
    setProject(null)
    setLintReport(null)
    setActivePageSlug('')
    setSelectedIds([])
    setSelectedLayer(null)
    setHoveredLayer(null)
    setLayersByScreen({})
    setErrorMessage(null)
    const recents = await api.getRecentProjects()
    setRecentProjects(recents)
  }, [])

  const handleSelectPage = useCallback((slug: string) => {
    setActivePageSlug(slug)
    setSelectedIds([])
    setSelectedLayer(null)
    setHoveredLayer(null)
  }, [])

  const handleCreatePage = useCallback(
    async (name: string) => {
      const api = window.uiflow
      if (!api || !project || isMutating) return
      setIsMutating(true)
      try {
        const updated = await api.createPage(name)
        setProject(updated)
        const created = updated.pages[updated.pages.length - 1]
        if (created) {
          setActivePageSlug(created.slug)
          setSelectedIds([])
          setSelectedLayer(null)
        }
      } finally {
        setIsMutating(false)
      }
    },
    [isMutating, project],
  )

  const handleRenamePage = useCallback(
    async (slug: string, newName: string) => {
      const api = window.uiflow
      if (!api || isMutating) return
      setIsMutating(true)
      try {
        const updated = await api.renamePage(slug, newName)
        setProject(updated)
      } finally {
        setIsMutating(false)
      }
    },
    [isMutating],
  )

  const handleDeletePage = useCallback(
    async (slug: string) => {
      const api = window.uiflow
      if (!api || isMutating) return
      setIsMutating(true)
      try {
        const updated = await api.deletePage(slug)
        setProject(updated)
        setActivePageSlug((prev) =>
          updated.pages.some((p) => p.slug === prev)
            ? prev
            : (updated.pages[0]?.slug ?? ''),
        )
        setSelectedIds([])
        setSelectedLayer(null)
      } finally {
        setIsMutating(false)
      }
    },
    [isMutating],
  )

  const handleRegenerateAgents = useCallback(
    async (targetLocale?: Locale) => {
      const api = window.uiflow
      if (!api || isMutating) return
      setIsMutating(true)
      try {
        const updated = await api.regenerateAgentsMd(targetLocale ?? locale)
        setProject(updated)
        showToast(t('toast.agentsUpdated'))
      } finally {
        setIsMutating(false)
      }
    },
    [isMutating, locale, showToast, t],
  )

  const handleCopyText = useCallback(
    async (text: string) => {
      if (window.uiflow?.copyText) {
        await window.uiflow.copyText(text)
      } else {
        await navigator.clipboard.writeText(text)
      }
      showToast(t('toast.textCopied'))
    },
    [showToast, t],
  )

  const handleLayoutChange = useCallback(
    (nextLayout: LayoutMap, commitImmediately = false) => {
      setProject((prev) => (prev ? { ...prev, layout: nextLayout } : prev))
      if (!commitImmediately) return

      if (layoutSaveTimerRef.current) clearTimeout(layoutSaveTimerRef.current)
      layoutSaveTimerRef.current = setTimeout(() => {
        layoutSaveTimerRef.current = null
        void window.uiflow?.saveLayout(nextLayout)
      }, 180)
    },
    [],
  )

  const handleDuplicateScreen = useCallback(
    async (screenId: string) => {
      const api = window.uiflow
      if (!api || isMutating) return
      setIsMutating(true)
      try {
        const updated = await api.duplicateScreen(screenId)
        setProject(updated)
      } finally {
        setIsMutating(false)
      }
    },
    [isMutating],
  )

  const handleDeleteScreens = useCallback(
    async (screenIds: string[]) => {
      const api = window.uiflow
      if (!api || isMutating || screenIds.length === 0) return
      setIsMutating(true)
      try {
        const updated = await api.deleteScreens(screenIds)
        setProject(updated)
        setSelectedIds([])
        setSelectedLayer(null)
        showToast(
          screenIds.length === 1
            ? t('toast.screenDeletedOne')
            : t('toast.screenDeletedMany', { count: screenIds.length }),
        )
      } finally {
        setIsMutating(false)
      }
    },
    [isMutating, showToast, t],
  )

  const handleSelectScreenFromTree = useCallback((screenId: string, additive: boolean) => {
    setSelectedLayer(null)
    if (additive) {
      setSelectedIds((prev) =>
        prev.includes(screenId) ? prev.filter((id) => id !== screenId) : [...prev, screenId],
      )
    } else {
      setSelectedIds([screenId])
    }
  }, [])

  const handleFocusScreen = useCallback((screenId: string) => {
    setFocusRequest((prev) => ({ screenId, seq: (prev?.seq ?? 0) + 1 }))
  }, [])

  const handleSelectLayer = useCallback(
    (layer: SelectedLayerRef) => {
      setSelectedLayer(layer)
      setSelectedLayerStyles(null)
      setSelectedIds([layer.screenId])
      setInspectorOpen(true)
      postToIframe(layer.screenId, { type: 'get-element-styles', path: layer.path })
    },
    [postToIframe],
  )

  const handleDeepSelectLayer = useCallback(
    (screenId: string, localX: number, localY: number, startTextEdit = false) => {
      const requestId = Date.now()
      if (startTextEdit) {
        pendingInlineEditReqRef.current = requestId
      }
      postToIframe(screenId, {
        type: 'hit-test',
        x: localX,
        y: localY,
        deep: true,
        requestId,
      })
    },
    [postToIframe],
  )

  const handlePreviewPatch = useCallback(
    (patch: ElementPatchPayload) => {
      if (!selectedLayer) return
      postToIframe(selectedLayer.screenId, {
        type: 'preview-patch',
        path: selectedLayer.path,
        patch,
      })
      if (patch.deleted) {
        setSelectedLayer(null)
        setSelectedLayerStyles(null)
      }
    },
    [postToIframe, selectedLayer],
  )

  const handleCommitPatch = useCallback(
    async (patch: ElementPatchPayload) => {
      if (!selectedLayer) return
      const targetScreenId = selectedLayer.screenId
      const targetPath = selectedLayer.path
      handlePreviewPatch(patch)

      const api = window.uiflow
      if (!api) return
      try {
        const res = await api.patchElement(targetScreenId, targetPath, patch)
        setHistoryStatus(res.history)
        if (res.nextPath && res.nextPath !== targetPath) {
          setSelectedLayer((prev) =>
            prev && prev.screenId === targetScreenId ? { ...prev, path: res.nextPath! } : prev,
          )
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        showToast(t('toast.patchError', { message }), 'error')
      }
    },
    [handlePreviewPatch, selectedLayer, showToast, t],
  )

  const activeEditableScreenId =
    selectedLayer?.screenId ?? (selectedIds.length === 1 ? selectedIds[0] : null)

  useEffect(() => {
    const api = window.uiflow
    if (!api || !activeEditableScreenId) {
      setHistoryStatus({ canUndo: false, canRedo: false })
      return
    }
    let active = true
    void api.getScreenHistory(activeEditableScreenId).then((status) => {
      if (active) setHistoryStatus(status)
    })
    return () => {
      active = false
    }
  }, [activeEditableScreenId])

  const handleUndo = useCallback(async () => {
    const api = window.uiflow
    if (!api || !activeEditableScreenId) return
    const res = await api.undoScreenEdit(activeEditableScreenId)
    setHistoryStatus(res.history)
    if (res.applied) {
      setSelectedLayer(null)
      setSelectedLayerStyles(null)
      setProject((prev) =>
        prev
          ? {
              ...prev,
              screens: prev.screens.map((s) =>
                s.id === activeEditableScreenId ? { ...s, updatedAt: Date.now() } : s,
              ),
            }
          : prev,
      )
      showToast(t('toast.undone'))
    }
  }, [activeEditableScreenId, showToast, t])

  const handleRedo = useCallback(async () => {
    const api = window.uiflow
    if (!api || !activeEditableScreenId) return
    const res = await api.redoScreenEdit(activeEditableScreenId)
    setHistoryStatus(res.history)
    if (res.applied) {
      setSelectedLayer(null)
      setSelectedLayerStyles(null)
      setProject((prev) =>
        prev
          ? {
              ...prev,
              screens: prev.screens.map((s) =>
                s.id === activeEditableScreenId ? { ...s, updatedAt: Date.now() } : s,
              ),
            }
          : prev,
      )
      showToast(t('toast.redone'))
    }
  }, [activeEditableScreenId, showToast, t])

  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo & redo shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (!activeEditableScreenId || inlineEditingScreenId) return
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyZ') {
        event.preventDefault()
        if (event.shiftKey) {
          void handleRedo()
        } else {
          void handleUndo()
        }
      } else if ((event.ctrlKey || event.metaKey) && event.code === 'KeyY') {
        event.preventDefault()
        void handleRedo()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeEditableScreenId, handleRedo, handleUndo, inlineEditingScreenId])

  const handleStartInlineEdit = useCallback(() => {
    if (!selectedLayer) return
    setInlineEditingScreenId(selectedLayer.screenId)
    postToIframe(selectedLayer.screenId, {
      type: 'start-inline-edit',
      path: selectedLayer.path,
    })
  }, [postToIframe, selectedLayer])

  const handleToggleLayerVisibility = useCallback(
    (screenId: string, layerPath: string, nextVisible: boolean) => {
      postToIframe(screenId, {
        type: 'toggle-visibility',
        path: layerPath,
        visible: nextVisible,
      })
      void window.uiflow
        ?.patchElement(screenId, layerPath, { visible: nextVisible })
        .then((res) => setHistoryStatus(res.history))
        .catch(() => {})
    },
    [postToIframe],
  )

  const handleCopyPng = useCallback(
    async (explicitScreenId?: string) => {
      const api = window.uiflow
      if (!api || isExporting) return
      const targetScreenId =
        explicitScreenId ?? selectedLayer?.screenId ?? (selectedIds.length === 1 ? selectedIds[0] : null)
      if (!targetScreenId) return

      setIsExporting(true)
      try {
        const res = await api.copyScreenPng({
          screenId: targetScreenId,
          scale: defaultExportScale,
          clip: !explicitScreenId && selectedLayer ? selectedLayer.rect : null,
        })
        if (res.bytes > 0) {
          showToast(t('toast.pngCopied', { scale: defaultExportScale }))
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        showToast(t('toast.exportError', { message }), 'error')
      } finally {
        setIsExporting(false)
      }
    },
    [defaultExportScale, isExporting, selectedIds, selectedLayer, showToast, t],
  )

  const handleExportSingle = useCallback(
    async (format: SingleExportFormat) => {
      const api = window.uiflow
      if (!api || isExporting) return
      const formatLabel = format === 'jpg' ? 'JPEG' : format.toUpperCase()

      // Multiple screens selected -> batch export (folder for PNG/JPEG/SVG/HTML, multi-page file for PDF)
      if (!selectedLayer && selectedIds.length > 1) {
        setIsExporting(true)
        try {
          const result = await api.exportBatch({
            screenIds: selectedIds,
            format,
            scale: defaultExportScale,
          })
          if (!result.canceled && result.filePath) {
            const count = result.count ?? selectedIds.length
            if (format === 'pdf') {
              showToast(t('toast.pdfBundleSaved', { count }))
            } else {
              showToast(t('toast.batchSaved', { format: formatLabel, count }))
            }
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          showToast(t('toast.exportError', { message }), 'error')
        } finally {
          setIsExporting(false)
        }
        return
      }

      const targetScreenId =
        selectedLayer?.screenId ?? (selectedIds.length === 1 ? selectedIds[0] : null)
      if (!targetScreenId) return

      setIsExporting(true)
      try {
        const result = await api.exportSingle({
          screenId: targetScreenId,
          format,
          scale: defaultExportScale,
          clip: selectedLayer ? selectedLayer.rect : null,
          layerLabel: selectedLayer?.label,
        })
        if (!result.canceled && result.filePath) {
          showToast(t('toast.fileSaved', { format: formatLabel }))
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        showToast(t('toast.exportError', { message }), 'error')
      } finally {
        setIsExporting(false)
      }
    },
    [defaultExportScale, isExporting, selectedIds, selectedLayer, showToast, t],
  )

  const handleExportZip = useCallback(
    async (options: ExportZipOptions) => {
      const api = window.uiflow
      if (!api || isExporting) return
      setIsExporting(true)
      try {
        const result = await api.exportZip(options)
        if (!result.canceled && result.filePath) {
          setShowExportZipModal(false)
          showToast(t('toast.zipSaved', { count: options.screenIds.length }))
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        showToast(t('toast.exportError', { message }), 'error')
      } finally {
        setIsExporting(false)
      }
    },
    [isExporting, showToast, t],
  )

  const handleExportReadyMockup = useCallback(() => {
    const targetIds = selectedLayer
      ? [selectedLayer.screenId]
      : selectedIds.length > 0
        ? selectedIds
        : []
    if (targetIds.length === 0) return
    void handleExportZip({
      screenIds: targetIds,
      includePng: true,
      pngScale: defaultExportScale,
      includeHtml: true,
      includeSvg: false,
      includeHandoffMd: true,
    })
  }, [defaultExportScale, handleExportZip, selectedIds, selectedLayer])

  // Ctrl+Shift+C shortcut to copy PNG screenshot to clipboard
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.code === 'KeyC') {
        if (!project) return
        const target = previewScreenId ?? selectedLayer?.screenId ?? (selectedIds.length === 1 ? selectedIds[0] : null)
        if (!target) return
        event.preventDefault()
        void handleCopyPng(previewScreenId ?? undefined)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleCopyPng, previewScreenId, project, selectedIds, selectedLayer])

  const handleSelectLintIssue = useCallback(
    (screenId: string, issue: LintIssue) => {
      setSelectedIds([screenId])
      if (issue.nodePath && issue.rect) {
        const layerRef: SelectedLayerRef = {
          screenId,
          path: issue.nodePath,
          label: issue.elementLabel || issue.elementTag || issue.rule,
          tag: issue.elementTag || 'div',
          rect: issue.rect,
          visible: true,
        }
        setSelectedLayer(layerRef)
        setSelectedLayerStyles(null)
        setInspectorOpen(true)
        postToIframe(screenId, { type: 'get-element-styles', path: issue.nodePath })
      }
      setFocusRequest((prev) => ({ screenId, seq: (prev?.seq ?? 0) + 1 }))
    },
    [postToIframe],
  )

  const handleRerunScreenAudit = useCallback(async (screenId: string) => {
    const report = await window.uiflow?.runScreenAudit(screenId)
    if (report) setLintReport(report)
  }, [])

  const handleClearLayerSelection = useCallback(() => {
    setSelectedLayer(null)
    setSelectedLayerStyles(null)
    setInlineEditingScreenId(null)
  }, [])

  const handleDeleteSelectedLayer = useCallback(() => {
    if (selectedLayer && !selectedLayer.fromInclude) {
      void handleCommitPatch({ deleted: true })
    }
  }, [handleCommitPatch, selectedLayer])

  const handleCollapseSidebar = useCallback(() => setSidebarOpen(false), [])
  const handleCollapseInspector = useCallback(() => setInspectorOpen(false), [])
  const handleOpenZipModal = useCallback(() => setShowExportZipModal(true), [])
  const handleOpenPreview = useCallback((screenId: string) => setPreviewScreenId(screenId), [])
  const handleOpenHistory = useCallback((screenId: string) => setHistoryScreenId(screenId), [])
  const handleOpenKickoffPrompt = useCallback(() => setAgentGuideTab('kickoff'), [])
  const handleCopyPngDefault = useCallback(() => {
    void handleCopyPng()
  }, [handleCopyPng])
  const handleExportSingleFormat = useCallback(
    (format: SingleExportFormat) => {
      void handleExportSingle(format)
    },
    [handleExportSingle],
  )
  const handleCopyTextVoid = useCallback(
    (text: string) => {
      void handleCopyText(text)
    },
    [handleCopyText],
  )
  const handleRerunScreenAuditVoid = useCallback(
    (screenId: string) => {
      void handleRerunScreenAudit(screenId)
    },
    [handleRerunScreenAudit],
  )
  const handleCommitPatchVoid = useCallback(
    (patch: ElementPatchPayload) => {
      void handleCommitPatch(patch)
    },
    [handleCommitPatch],
  )

  const handleCreateOrUpdateProject = useCallback(
    async (options: CreateProjectOptions) => {
      const api = window.uiflow
      if (!api || isOpening) return
      setIsOpening(true)
      setErrorMessage(null)
      try {
        if (createProjectModalMode === 'edit' && project) {
          const updated = await api.updateProjectMeta({
            name: options.name,
            designSourceMode: options.designSourceMode,
            sourceFolders: options.sourceFolders,
            referenceFolders: options.referenceFolders,
          })
          setProject(updated)
          const recents = await api.getRecentProjects()
          setRecentProjects(recents)
          setCreateProjectModalMode(null)
          setAgentGuideTab('kickoff')
        } else if (createProjectModalMode === 'edit-card' && editingCardMeta) {
          const updatedRecents = await api.updateRecentProject(editingCardMeta.folderPath, options)
          setRecentProjects(updatedRecents)
          setEditingCardMeta(null)
          setCreateProjectModalMode(null)
        } else {
          const opened = await api.createProject(options)
          setProject(opened)
          setActivePageSlug(opened.pages[0]?.slug ?? '')
          setSelectedIds([])
          setSelectedLayer(null)
          setHoveredLayer(null)
          setLayersByScreen({})
          setDismissedInitBanner(true)
          const [recents, tokens, report] = await Promise.all([
            api.getRecentProjects(),
            api.readProjectTokens(),
            api.getLintReport(),
          ])
          setRecentProjects(recents)
          setProjectTokens(tokens)
          setLintReport(report)
          setCreateProjectModalMode(null)
          setAgentGuideTab('kickoff')
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        setErrorMessage(t('welcome.errorOpen', { message }))
        showToast(message, 'error')
      } finally {
        setIsOpening(false)
      }
    },
    [createProjectModalMode, editingCardMeta, isOpening, project, showToast, t],
  )

  const handleChangeProjectAiLanguage = useCallback((langCode: string) => {
    void window.uiflow?.updateProjectMeta({ aiReplyLanguage: langCode }).then((updated) => {
      setProject(updated)
    })
  }, [])

  const currentPageSlug = activePageSlug || project?.pages[0]?.slug || ''

  const visibleScreens = useMemo(() => {
    if (!project) return []
    return project.screens.filter((screen) => screen.pageSlug === currentPageSlug)
  }, [currentPageSlug, project])

  return (
    <div className="uf-shell">
      <SplashScreen ready={appReady} />

      <header className="uf-topbar">
        <div className="uf-topbar-left">
          <div className="uf-project-nav uf-no-drag" ref={projectMenuRef}>
            {project ? (
              <button
                type="button"
                className="uf-brand-home-btn"
                title={t('topbar.backToProjects')}
                aria-label={t('topbar.backToProjects')}
                onClick={() => {
                  setProjectMenuOpen(false)
                  void handleCloseProject()
                }}
              >
                <span className="uf-brand-mark" aria-hidden="true">
                  <AppLogoIcon size={15} strokeWidth={20} />
                </span>
              </button>
            ) : (
              <span className="uf-brand-home-static" aria-hidden="true">
                <span className="uf-brand-mark">
                  <AppLogoIcon size={15} strokeWidth={20} />
                </span>
              </span>
            )}

            {project ? (
              <>
                <button
                  type="button"
                  className={`uf-project-switcher ${projectMenuOpen ? 'is-open' : ''}`}
                  title={t('topbar.switchProjectHint')}
                  aria-haspopup="menu"
                  aria-expanded={projectMenuOpen}
                  onClick={() => setProjectMenuOpen((prev) => !prev)}
                >
                  <span className="uf-project-switcher-name">{project.name}</span>
                  <ChevronDownIcon
                    size={13}
                    strokeWidth={1.7}
                    className={`uf-project-switcher-chevron ${projectMenuOpen ? 'is-open' : ''}`}
                  />
                </button>

                {projectMenuOpen && (
                  <div
                    className="uf-project-dropdown"
                    role="menu"
                    aria-label={t('project.switch')}
                  >
                    <div className="uf-project-dropdown-header">{t('welcome.recentTitle')}</div>
                    <div className="uf-project-dropdown-list">
                      {recentProjects.length === 0 ? (
                        <div className="uf-project-dropdown-empty">{t('welcome.recentEmpty')}</div>
                      ) : (
                        recentProjects.map((proj) => {
                          const isCurrent =
                            proj.path.toLowerCase() === project.rootPath.toLowerCase()
                          return (
                            <button
                              key={proj.path}
                              type="button"
                              role="menuitem"
                              className={`uf-project-dropdown-item ${isCurrent ? 'is-current' : ''}`}
                              disabled={isOpening}
                              onClick={() => {
                                setProjectMenuOpen(false)
                                if (!isCurrent) void openFolderByPath(proj.path)
                              }}
                            >
                              <div className="uf-project-dropdown-item-main">
                                <span className="uf-project-dropdown-item-name">
                                  {proj.pinned && (
                                    <span className="uf-project-dropdown-pin" aria-hidden="true">
                                      <PinIcon size={10} filled />
                                    </span>
                                  )}
                                  {proj.name}
                                </span>
                                <span className="uf-project-dropdown-item-path" title={proj.path}>
                                  {proj.path}
                                </span>
                              </div>
                              {isCurrent && (
                                <span className="uf-project-dropdown-check" aria-hidden="true">
                                  <CheckIcon size={12} />
                                </span>
                              )}
                            </button>
                          )
                        })
                      )}
                    </div>
                    <div className="uf-project-dropdown-divider" />
                    <div className="uf-project-dropdown-footer">
                      <button
                        type="button"
                        role="menuitem"
                        className="uf-project-dropdown-action"
                        onClick={() => {
                          setProjectMenuOpen(false)
                          setCreateProjectModalMode('create')
                        }}
                      >
                        <PlusIcon size={13} />
                        <span>{t('welcome.createProject')}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="uf-project-dropdown-action"
                        onClick={() => {
                          setProjectMenuOpen(false)
                          void handlePickFolder()
                        }}
                      >
                        <FolderOpenIcon size={13} />
                        <span>{t('welcome.openFolder')}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="uf-project-dropdown-action"
                        onClick={() => {
                          setProjectMenuOpen(false)
                          void handleCloseProject()
                        }}
                      >
                        <Grid2x2Icon size={13} />
                        <span>{t('topbar.allProjects')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <span className="uf-brand-title">{t('app.name')}</span>
            )}
          </div>
        </div>

        <div className="uf-topbar-right">
          {project && (
            <>
              <div className="uf-segmented" role="group" aria-label={t('editor.history')}>
                <button
                  type="button"
                  className="uf-seg-btn is-icon-only"
                  disabled={!historyStatus.canUndo}
                  title={`${t('editor.undo')} (Ctrl+Z)`}
                  aria-label={t('editor.undo')}
                  onClick={() => void handleUndo()}
                >
                  <UndoIcon size={14} />
                </button>
                <span className="uf-seg-sep" aria-hidden="true" />
                <button
                  type="button"
                  className="uf-seg-btn is-icon-only"
                  disabled={!historyStatus.canRedo}
                  title={`${t('editor.redo')} (Ctrl+Shift+Z)`}
                  aria-label={t('editor.redo')}
                  onClick={() => void handleRedo()}
                >
                  <RedoIcon size={14} />
                </button>
              </div>

              <button
                type="button"
                className="uf-btn-topbar-accent"
                onClick={() => setAgentGuideTab('kickoff')}
              >
                <SparkleIcon size={14} />
                <span>{t('topbar.aiDocs')}</span>
              </button>

              <span className="uf-topbar-sep" aria-hidden="true" />
            </>
          )}

          <SlidingSegmentedControl<Locale>
            value={locale}
            onChange={applyLocale}
            ariaLabel={t('locale.label')}
            options={[
              { value: 'ru', label: t('locale.ru') },
              { value: 'en', label: t('locale.en') },
            ]}
          />

          <SlidingSegmentedControl<ThemeMode>
            value={theme}
            onChange={applyTheme}
            ariaLabel={t('theme.label')}
            className="uf-theme-switch"
            options={[
              {
                value: 'dark',
                ariaLabel: t('theme.dark'),
                title: t('theme.dark'),
                label: (
                  <>
                    <MoonIcon size={13} />
                    <span className="uf-theme-label">{t('theme.dark')}</span>
                  </>
                ),
              },
              {
                value: 'light',
                ariaLabel: t('theme.light'),
                title: t('theme.light'),
                label: (
                  <>
                    <SunIcon size={13} />
                    <span className="uf-theme-label">{t('theme.light')}</span>
                  </>
                ),
              },
            ]}
          />

          <button
            type="button"
            className="uf-icon-btn"
            title={t('settings.title')}
            aria-label={t('settings.title')}
            onClick={() => setShowSettingsModal(true)}
          >
            <GearIcon size={16} />
          </button>

          <span className="uf-topbar-sep" aria-hidden="true" />

          <WindowControls />
        </div>
      </header>

      {!project ? (
        <WelcomeScreen
          recentProjects={recentProjects}
          isOpening={isOpening}
          errorMessage={errorMessage}
          onCreateProject={() => {
            setEditingCardMeta(null)
            setCreateProjectModalMode('create')
          }}
          onPickFolder={handlePickFolder}
          onOpenRecent={openFolderByPath}
          onTogglePinRecent={(projectPath) => void handleTogglePinRecent(projectPath)}
          onReorderRecent={(orderedPaths) => void handleReorderRecent(orderedPaths)}
          onEditRecent={(projectPath) => void handleEditRecent(projectPath)}
          onRemoveRecent={handleRemoveRecent}
        />
      ) : (
        <div
          className={`uf-workspace ${!sidebarOpen || (selectedLayer && !inspectorOpen) ? 'has-collapsed-dock' : ''}`}
        >
          <div className={`uf-panel-slot is-left ${sidebarOpen ? 'is-open' : 'is-collapsed'}`}>
            <Sidebar
              project={project}
              activePageSlug={currentPageSlug}
              visibleScreens={visibleScreens}
              layersByScreen={layersByScreen}
              selectedScreenIds={selectedIds}
              selectedLayer={selectedLayer}
              hoveredLayer={hoveredLayer}
              isMutating={isMutating}
              onCollapse={handleCollapseSidebar}
              onSelectPage={handleSelectPage}
              onCreatePage={handleCreatePage}
              onRenamePage={handleRenamePage}
              onDeletePage={handleDeletePage}
              onSelectScreen={handleSelectScreenFromTree}
              onFocusScreen={handleFocusScreen}
              onSelectLayer={handleSelectLayer}
              onHoverLayer={setHoveredLayer}
              onToggleLayerVisibility={handleToggleLayerVisibility}
            />
          </div>

          <button
            type="button"
            className={`uf-collapsed-dock is-left ${sidebarOpen ? 'is-hidden' : 'is-visible'}`}
            title={`${t('sidebar.expand')} (Ctrl+\\)`}
            aria-label={t('sidebar.expand')}
            aria-hidden={sidebarOpen}
            tabIndex={sidebarOpen ? -1 : 0}
            onClick={() => setSidebarOpen(true)}
          >
            <span className="uf-dock-title">{t('sidebar.collapsedDockTitle')}</span>
            <span className="uf-icon-btn is-sm" aria-hidden="true">
              <ExpandDownIcon size={13} />
            </span>
          </button>

          <main className="canvas-stage-shell">
            {(project.wasInitialized && !dismissedInitBanner) || !project.hasAgentsMd ? (
              <div className="canvas-banners-stack">
                {project.wasInitialized && !dismissedInitBanner && (
                  <div className="alert-banner is-info">
                    <SparkleIcon size={15} />
                    <span className="alert-text">{t('project.initializedBanner')}</span>
                    <button
                      type="button"
                      className="uf-icon-btn is-sm"
                      aria-label={t('common.close')}
                      onClick={() => setDismissedInitBanner(true)}
                    >
                      <CloseIcon size={14} />
                    </button>
                  </div>
                )}

                {!project.hasAgentsMd && (
                  <div className="alert-banner is-warning">
                    <SparkleIcon size={15} />
                    <span className="alert-text">{t('project.missingAgentsBanner')}</span>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={isMutating}
                      onClick={() => void handleRegenerateAgents()}
                    >
                      {isMutating ? t('project.creatingAgents') : t('project.createAgentsBtn')}
                    </button>
                  </div>
                )}
              </div>
            ) : null}

            <InfiniteCanvas
              pageKey={`${project.rootPath}::${currentPageSlug}`}
              screens={visibleScreens}
              layout={project.layout}
              selectedIds={selectedIds}
              selectedLayer={selectedLayer}
              hoveredLayer={hoveredLayer}
              lintReport={enableDesignLinter ? lintReport : null}
              inlineEditingScreenId={inlineEditingScreenId}
              selectionStyle={selectionStyle}
              focusRequest={focusRequest}
              isExporting={isExporting}
              isModalOpen={Boolean(
                showSettingsModal ||
                  showExportZipModal ||
                  createProjectModalMode ||
                  agentGuideTab ||
                  historyScreenId ||
                  previewScreenId,
              )}
              onRegisterIframe={handleRegisterIframe}
              onSelectedIdsChange={setSelectedIds}
              onClearLayerSelection={handleClearLayerSelection}
              onDeleteSelectedLayer={handleDeleteSelectedLayer}
              onDeepSelectLayer={handleDeepSelectLayer}
              onSelectLintIssue={handleSelectLintIssue}
              onCopyText={handleCopyTextVoid}
              onRerunScreenAudit={handleRerunScreenAuditVoid}
              onLayoutChange={handleLayoutChange}
              onDuplicateScreen={handleDuplicateScreen}
              onDeleteScreens={handleDeleteScreens}
              onCopyPng={handleCopyPngDefault}
              onExportReadyMockup={handleExportReadyMockup}
              onExportFormat={handleExportSingleFormat}
              onOpenZipModal={handleOpenZipModal}
              onOpenPreview={handleOpenPreview}
              onOpenHistory={handleOpenHistory}
              onOpenKickoffPrompt={handleOpenKickoffPrompt}
            />
          </main>

          {selectedLayer && (
            <>
              <div
                className={`uf-panel-slot is-right ${inspectorOpen ? 'is-open' : 'is-collapsed'}`}
              >
                <PropertyInspector
                  layer={selectedLayer}
                  styles={selectedLayerStyles}
                  tokens={projectTokens}
                  onPreviewPatch={handlePreviewPatch}
                  onCommitPatch={handleCommitPatchVoid}
                  onStartInlineEdit={handleStartInlineEdit}
                  onCollapse={handleCollapseInspector}
                />
              </div>

              <button
                type="button"
                className={`uf-collapsed-dock is-right ${inspectorOpen ? 'is-hidden' : 'is-visible'}`}
                title={t('inspector.expand')}
                aria-label={t('inspector.expand')}
                aria-hidden={inspectorOpen}
                tabIndex={inspectorOpen ? -1 : 0}
                onClick={() => setInspectorOpen(true)}
              >
                <span className="uf-icon-btn is-sm" aria-hidden="true">
                  <ExpandDownIcon size={13} />
                </span>
                <div className="uf-inspector-title-wrap">
                  <span className="uf-inspector-title" title={selectedLayer.label}>
                    {selectedLayer.label}
                  </span>
                  <span className="uf-inspector-tag">&lt;{selectedLayer.tag}&gt;</span>
                </div>
              </button>
            </>
          )}
        </div>
      )}

      {project && previewScreenId && (
        <PrototypePreview
          screens={project.screens}
          initialScreenId={previewScreenId}
          isCopying={isExporting}
          onCopyScreenshot={(screenId) => void handleCopyPng(screenId)}
          onMissingLink={(href) => showToast(t('preview.missingLink', { href }), 'error')}
          onClose={() => setPreviewScreenId(null)}
        />
      )}

      {project && historyScreenId && (
        (() => {
          const targetScreen = project.screens.find((s) => s.id === historyScreenId)
          if (!targetScreen) return null
          return (
            <VersionHistoryModal
              screen={targetScreen}
              onRestored={(screenId, version) => {
                setProject((prev) =>
                  prev
                    ? {
                        ...prev,
                        screens: prev.screens.map((s) =>
                          s.id === screenId ? { ...s, updatedAt: Date.now() } : s,
                        ),
                      }
                    : prev,
                )
                setHistoryStatus({ canUndo: false, canRedo: false })
                showToast(t('toast.versionRestored', { version }))
              }}
              onClose={() => setHistoryScreenId(null)}
            />
          )
        })()
      )}

      {project && showExportZipModal && (
        <ExportZipModal
          screens={
            selectedIds.length > 0
              ? project.screens.filter((s) => selectedIds.includes(s.id))
              : visibleScreens
          }
          defaultScale={defaultExportScale}
          isExporting={isExporting}
          exportProgress={exportProgress}
          onCancelExport={() => void window.uiflow?.cancelExport()}
          onExport={handleExportZip}
          onClose={() => setShowExportZipModal(false)}
        />
      )}

      {createProjectModalMode && (
        <CreateProjectModal
          mode={createProjectModalMode}
          initialName={
            createProjectModalMode === 'edit' && project
              ? project.name
              : createProjectModalMode === 'edit-card' && editingCardMeta
                ? editingCardMeta.name
                : ''
          }
          initialFolderPath={
            createProjectModalMode === 'edit' && project
              ? project.rootPath
              : createProjectModalMode === 'edit-card' && editingCardMeta
                ? editingCardMeta.folderPath
                : ''
          }
          initialDesignSourceMode={
            createProjectModalMode === 'edit' && project?.designSourceMode
              ? project.designSourceMode
              : createProjectModalMode === 'edit-card' && editingCardMeta
                ? editingCardMeta.designSourceMode
                : 'scratch'
          }
          initialSourceFolders={
            createProjectModalMode === 'edit' && project
              ? (project.sourceFolders ?? [])
              : createProjectModalMode === 'edit-card' && editingCardMeta
                ? editingCardMeta.sourceFolders
                : []
          }
          initialReferenceFolders={
            createProjectModalMode === 'edit' && project
              ? (project.referenceFolders ?? [])
              : createProjectModalMode === 'edit-card' && editingCardMeta
                ? editingCardMeta.referenceFolders
                : []
          }
          isSubmitting={isOpening}
          onSubmit={handleCreateOrUpdateProject}
          onClose={() => {
            setCreateProjectModalMode(null)
            setEditingCardMeta(null)
          }}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          settings={{
            locale,
            theme,
            selectionStyle,
            defaultExportScale,
            enableDesignLinter,
            enableAutoPreviews,
            historyLimitPerScreen,
          }}
          onUpdateSettings={handleUpdateSettings}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {project && agentGuideTab && (
        <AgentGuideModal
          projectName={project.name}
          projectRootPath={project.rootPath}
          designStatus={project.designStatus}
          designSourceMode={project.designSourceMode}
          sourceFolders={project.sourceFolders}
          referenceFolders={project.referenceFolders}
          aiReplyLanguage={project.aiReplyLanguage}
          defaultLocale={locale}
          initialTab={agentGuideTab}
          isBusy={isMutating}
          onChangeAiLanguage={handleChangeProjectAiLanguage}
          onEditFolders={() => {
            setAgentGuideTab(null)
            setCreateProjectModalMode('edit')
          }}
          onRegenerateAgents={handleRegenerateAgents}
          onCopyText={handleCopyText}
          onClose={() => setAgentGuideTab(null)}
        />
      )}

      {exportProgress && !showExportZipModal && (
        <div className="uf-export-progress-card" role="status" aria-live="polite">
          <div className="uf-export-progress-head">
            <span className="uf-export-progress-title">
              {exportProgress.phase === 'packaging'
                ? exportProgress.kind === 'batch'
                  ? t('export.progressSavingFiles')
                  : t('export.progressPackaging')
                : exportProgress.kind === 'copy'
                  ? t('export.progressCopy')
                  : exportProgress.kind === 'single'
                    ? t('export.progressSingle')
                    : t('export.progressRendering', {
                        current: Math.min(exportProgress.current, exportProgress.total),
                        total: exportProgress.total,
                      })}
            </span>
            <div className="uf-export-progress-actions">
              {(exportProgress.kind === 'zip' || exportProgress.kind === 'batch') &&
                exportProgress.total > 0 && (
                <span className="uf-export-progress-pct">
                  {exportProgress.phase === 'packaging'
                    ? '100%'
                    : `${Math.min(100, Math.round((exportProgress.current / exportProgress.total) * 100))}%`}
                </span>
              )}
              <button
                type="button"
                className="uf-export-cancel-btn"
                onClick={() => void window.uiflow?.cancelExport()}
              >
                {t('common.cancel')}
              </button>
            </div>
          </div>
          {exportProgress.screenTitle && exportProgress.phase === 'rendering' && (
            <div className="uf-export-progress-sub" title={exportProgress.screenTitle}>
              {exportProgress.screenTitle}
            </div>
          )}
          <div className="uf-export-progress-bar">
            <div
              className="uf-export-progress-fill"
              style={{
                width: `${
                  exportProgress.phase === 'packaging'
                    ? 100
                    : exportProgress.total > 0
                      ? Math.max(
                          8,
                          Math.min(
                            100,
                            Math.round((exportProgress.current / exportProgress.total) * 100),
                          ),
                        )
                      : 25
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`app-toast ${toast.kind === 'error' ? 'is-error' : ''}`}
          role="status"
          aria-live="polite"
        >
          {toast.message}
        </div>
      )}
    </div>
  )
}

export function App() {
  return (
    <I18nProvider initialLocale={readStoredLocale()}>
      <AppShell />
    </I18nProvider>
  )
}

export default App
