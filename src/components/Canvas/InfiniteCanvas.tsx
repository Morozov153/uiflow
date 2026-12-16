import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { FileCode2, Sparkles } from 'lucide-react'
import { useI18n } from '../../i18n'
import {
  type CameraState,
  type Point,
  type Rect,
  type SnapGuide,
  computeSnapDelta,
  findIntersectingScreens,
  fitBoundsToViewport,
  getScreenRect,
  getScreensBoundingBox,
  isRectInViewport,
  normalizeRect,
  screenToWorld,
  tidyUpLayout,
  worldToScreen,
  zoomAroundPoint,
} from '../../shared/layout-algo'
import type {
  ArtboardPosition,
  LayoutMap,
  LintIssue,
  ProjectLintReport,
  ScreenInfo,
  SelectedLayerRef,
  SelectionStyle,
  SingleExportFormat,
} from '../../shared/types'
import { SelectionBar } from '../TopBar/SelectionBar'
import { ArtboardFrame, ArtboardScreenHeader } from './ArtboardFrame'
import { ContextMenu, type ContextMenuState } from './ContextMenu'
import { LintPopover, type LintPopoverState } from './LintPopover'
import { ZoomControls } from './ZoomControls'

export interface CanvasFocusRequest {
  screenId: string
  seq: number
}

interface InfiniteCanvasProps {
  pageKey: string
  screens: ScreenInfo[]
  layout: LayoutMap
  selectedIds: string[]
  selectedLayer: SelectedLayerRef | null
  hoveredLayer: SelectedLayerRef | null
  lintReport?: ProjectLintReport | null
  inlineEditingScreenId: string | null
  selectionStyle: SelectionStyle
  focusRequest: CanvasFocusRequest | null
  isExporting?: boolean
  isModalOpen?: boolean
  onRegisterIframe: (screenId: string, iframe: HTMLIFrameElement | null) => void
  onSelectedIdsChange: (ids: string[]) => void
  onClearLayerSelection: () => void
  onDeleteSelectedLayer?: () => void
  onDeepSelectLayer: (screenId: string, localX: number, localY: number, startTextEdit?: boolean) => void
  onSelectLintIssue?: (screenId: string, issue: LintIssue) => void
  onCopyText?: (text: string) => void
  onRerunScreenAudit?: (screenId: string) => void
  onLayoutChange: (nextLayout: LayoutMap, commitImmediately?: boolean) => void
  onDuplicateScreen: (screenId: string) => void
  onDeleteScreens: (screenIds: string[]) => void
  onCopyPng?: () => void
  onExportReadyMockup?: () => void
  onExportFormat?: (format: SingleExportFormat) => void
  onOpenZipModal?: () => void
  onOpenPreview?: (screenId: string) => void
  onOpenHistory?: (screenId: string) => void
  onOpenKickoffPrompt?: () => void
}

interface PanSession {
  button: number
  startClientX: number
  startClientY: number
  startCamera: CameraState
  moved: boolean
  targetScreenId: string | null
}

interface MarqueeSession {
  startScreen: Point
  startWorld: Point
  currentScreen: Point
  additive: boolean
  effectiveAdditive: boolean
  baseSelection: string[]
  moved: boolean
}

interface DragArtboardSession {
  screenIds: string[]
  startClientX: number
  startClientY: number
  initialPositions: Record<string, { x: number; y: number }>
  moved: boolean
}

function computeGridStep(zoom: number): number {
  let step = 24 * zoom
  while (step < 14) step *= 2
  while (step > 48) step /= 2
  return step
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function isMultiSelectModifier(
  event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean },
  style: SelectionStyle,
): boolean {
  if (event.ctrlKey || event.metaKey) return true
  return style === 'figma' && event.shiftKey
}

function isDeepSelectModifier(
  event: { ctrlKey: boolean; metaKey: boolean; altKey: boolean },
  _style: SelectionStyle,
): boolean {
  return event.altKey
}

export function InfiniteCanvas({
  pageKey,
  screens,
  layout,
  selectedIds,
  selectedLayer,
  hoveredLayer,
  lintReport,
  inlineEditingScreenId,
  selectionStyle,
  focusRequest,
  isExporting,
  isModalOpen = false,
  onRegisterIframe,
  onSelectedIdsChange,
  onClearLayerSelection,
  onDeleteSelectedLayer,
  onDeepSelectLayer,
  onSelectLintIssue,
  onCopyText,
  onRerunScreenAudit,
  onLayoutChange,
  onDuplicateScreen,
  onDeleteScreens,
  onCopyPng,
  onExportReadyMockup,
  onExportFormat,
  onOpenZipModal,
  onOpenPreview,
  onOpenHistory,
  onOpenKickoffPrompt,
}: InfiniteCanvasProps) {
  const { t } = useI18n()
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const worldRef = useRef<HTMLDivElement | null>(null)
  const gridLayerRef = useRef<HTMLDivElement | null>(null)
  const headersLayerRef = useRef<HTMLDivElement | null>(null)
  const zoomValueRef = useRef<HTMLButtonElement | null>(null)
  const [viewportSize, setViewportSize] = useState({ width: 1200, height: 800 })
  const [camera, setCamera] = useState<CameraState>({ x: 64, y: 64, zoom: 0.75 })
  const [hoveredScreenId, setHoveredScreenId] = useState<string | null>(null)
  const [spacePressed, setSpacePressed] = useState(false)
  const [isPanning, setIsPanning] = useState(false)
  const [isDraggingArtboard, setIsDraggingArtboard] = useState(false)
  const [marqueeRect, setMarqueeRect] = useState<Rect | null>(null)
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([])
  const [dragPositions, setDragPositions] = useState<Record<string, ArtboardPosition> | null>(null)
  const [mountedBudget, setMountedBudget] = useState<number>(8)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [lintPopover, setLintPopover] = useState<LintPopoverState | null>(null)
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null)

  const cameraRef = useRef(camera)
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const dragPositionsRef = useRef(dragPositions)
  dragPositionsRef.current = dragPositions
  const screensRef = useRef(screens)
  screensRef.current = screens
  const selectedIdsRef = useRef(selectedIds)
  selectedIdsRef.current = selectedIds
  const selectedLayerRef = useRef(selectedLayer)
  selectedLayerRef.current = selectedLayer
  const selectionStyleRef = useRef(selectionStyle)
  selectionStyleRef.current = selectionStyle

  const panSessionRef = useRef<PanSession | null>(null)
  const marqueeSessionRef = useRef<MarqueeSession | null>(null)
  const dragSessionRef = useRef<DragArtboardSession | null>(null)
  const fittedPageKeyRef = useRef<string>('')
  const pendingCameraRef = useRef<CameraState | null>(null)
  const cameraRafRef = useRef<number>(0)
  const zoomSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isDomInteractingRef = useRef<boolean>(false)
  const lastGridStepRef = useRef<number>(computeGridStep(0.75))
  const lastZoomPercentRef = useRef<number>(75)
  const lastZoomTextTsRef = useRef<number>(0)
  const viewportRectRef = useRef<{ left: number; top: number; width: number; height: number }>({
    left: 0,
    top: 0,
    width: 1200,
    height: 800,
  })
  const pendingDragRef = useRef<{
    positions: Record<string, ArtboardPosition>
    guides: SnapGuide[]
  } | null>(null)
  const dragRafRef = useRef<number>(0)
  const pendingMarqueeRef = useRef<{ rect: Rect; ids: string[] } | null>(null)
  const marqueeRafRef = useRef<number>(0)
  const marqueeEdgeRafRef = useRef<number>(0)
  const marqueeEdgeLastTsRef = useRef<number>(0)
  const retainedFramesRef = useRef<Map<string, number>>(new Map())
  const retainSeqRef = useRef<number>(0)

  const handleOpenLintPopover = useCallback((screenId: string, x: number, y: number) => {
    setLintPopover({ screenId, x, y })
  }, [])

  const applyCameraToDom = useCallback(
    (cam: CameraState, interactive: boolean, forceZoomText = false) => {
      const world = worldRef.current
      if (world) {
        if (interactive) {
          world.classList.add('is-interacting')
          world.style.transform = `translate3d(${cam.x.toFixed(2)}px, ${cam.y.toFixed(2)}px, 0) scale(${cam.zoom})`
        } else {
          world.classList.remove('is-interacting')
          world.style.transform = `translate(${cam.x.toFixed(2)}px, ${cam.y.toFixed(2)}px) scale(${cam.zoom})`
        }
      }

      const grid = gridLayerRef.current
      if (grid) {
        if (!interactive) {
          const step = computeGridStep(cam.zoom)
          if (Math.abs(step - lastGridStepRef.current) > 0.01) {
            lastGridStepRef.current = step
            grid.style.backgroundSize = `${step.toFixed(2)}px ${step.toFixed(2)}px`
          }
        }
        const appliedStep = lastGridStepRef.current || computeGridStep(cam.zoom)
        const modX = (((cam.x % appliedStep) + appliedStep) % appliedStep) - appliedStep
        const modY = (((cam.y % appliedStep) + appliedStep) % appliedStep) - appliedStep
        grid.style.transform = `translate3d(${modX.toFixed(2)}px, ${modY.toFixed(2)}px, 0)`
      }

      const headersLayer = headersLayerRef.current
      if (headersLayer) {
        headersLayer.classList.toggle('is-interacting', interactive)
        const positions = dragPositionsRef.current
        const curLayout = layoutRef.current
        const children = headersLayer.children
        for (let i = 0; i < children.length; i += 1) {
          const el = children[i] as HTMLElement
          const id = el.dataset.headScreenId
          if (!id) continue
          const pos = positions?.[id] ?? curLayout[id]
          if (!pos) continue
          const sx = pos.x * cam.zoom + cam.x
          const sy = pos.y * cam.zoom + cam.y
          el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy - 24)}px, 0)`
        }
      }

      const zoomBtn = zoomValueRef.current
      if (zoomBtn) {
        const pct = Math.round(cam.zoom * 100)
        const now = performance.now()
        const shouldUpdate =
          !interactive ||
          forceZoomText ||
          (pct !== lastZoomPercentRef.current && now - lastZoomTextTsRef.current >= 60)
        if (shouldUpdate) {
          lastZoomPercentRef.current = pct
          lastZoomTextTsRef.current = now
          zoomBtn.textContent = `${pct}%`
        }
      }
    },
    [],
  )

  const settleCameraToReact = useCallback(() => {
    if (zoomSettleTimerRef.current) {
      clearTimeout(zoomSettleTimerRef.current)
      zoomSettleTimerRef.current = null
    }
    if (cameraRafRef.current) {
      cancelAnimationFrame(cameraRafRef.current)
      cameraRafRef.current = 0
    }
    const finalCam = pendingCameraRef.current ?? cameraRef.current
    pendingCameraRef.current = null
    cameraRef.current = finalCam
    isDomInteractingRef.current = false
    applyCameraToDom(finalCam, false)
    setCamera(finalCam)
  }, [applyCameraToDom])

  const commitCameraNow = useCallback(
    (next: CameraState | ((prev: CameraState) => CameraState)) => {
      if (zoomSettleTimerRef.current) {
        clearTimeout(zoomSettleTimerRef.current)
        zoomSettleTimerRef.current = null
      }
      if (cameraRafRef.current) {
        cancelAnimationFrame(cameraRafRef.current)
        cameraRafRef.current = 0
      }
      pendingCameraRef.current = null
      isDomInteractingRef.current = false
      const resolved = typeof next === 'function' ? next(cameraRef.current) : next
      cameraRef.current = resolved
      applyCameraToDom(resolved, false)
      setCamera(resolved)
    },
    [applyCameraToDom],
  )

  const scheduleCameraUpdate = useCallback(
    (updater: (prev: CameraState) => CameraState, autoSettleMs = 0) => {
      const base = pendingCameraRef.current ?? cameraRef.current
      const next = updater(base)
      pendingCameraRef.current = next
      cameraRef.current = next
      isDomInteractingRef.current = true
      if (!cameraRafRef.current) {
        cameraRafRef.current = requestAnimationFrame(() => {
          cameraRafRef.current = 0
          const committed = pendingCameraRef.current
          if (committed) {
            applyCameraToDom(committed, true)
          }
        })
      }
      if (zoomSettleTimerRef.current) {
        clearTimeout(zoomSettleTimerRef.current)
        zoomSettleTimerRef.current = null
      }
      if (autoSettleMs > 0) {
        zoomSettleTimerRef.current = setTimeout(() => {
          zoomSettleTimerRef.current = null
          settleCameraToReact()
        }, autoSettleMs)
      }
    },
    [applyCameraToDom, settleCameraToReact],
  )

  // Keep DOM transform/grid/headers synced if a background React re-render happens mid-gesture
  useLayoutEffect(() => {
    if (isDomInteractingRef.current) {
      applyCameraToDom(cameraRef.current, true, true)
    }
  })

  useEffect(() => {
    return () => {
      if (zoomSettleTimerRef.current) {
        clearTimeout(zoomSettleTimerRef.current)
        zoomSettleTimerRef.current = null
      }
      if (cameraRafRef.current) {
        cancelAnimationFrame(cameraRafRef.current)
        cameraRafRef.current = 0
      }
      if (dragRafRef.current) {
        cancelAnimationFrame(dragRafRef.current)
        dragRafRef.current = 0
      }
      if (marqueeRafRef.current) {
        cancelAnimationFrame(marqueeRafRef.current)
        marqueeRafRef.current = 0
      }
      if (marqueeEdgeRafRef.current) {
        cancelAnimationFrame(marqueeEdgeRafRef.current)
        marqueeEdgeRafRef.current = 0
      }
    }
  }, [])

  // Reset keep-alive LRU and progressively mount iframes in rAF batches on large pages (> 8 screens)
  useEffect(() => {
    retainedFramesRef.current.clear()
    retainSeqRef.current = 0
    if (screens.length <= 8) {
      setMountedBudget(screens.length)
      return
    }
    setMountedBudget(8)
    let cancelled = false
    let frameCount = 0
    let rafId = 0
    const step = () => {
      if (cancelled) return
      frameCount += 1
      if (frameCount % 2 === 0) {
        setMountedBudget((prev) => {
          const next = Math.min(screens.length, prev + 4)
          if (next < screens.length) {
            rafId = requestAnimationFrame(step)
          }
          return next
        })
      } else {
        rafId = requestAnimationFrame(step)
      }
    }
    rafId = requestAnimationFrame(step)
    return () => {
      cancelled = true
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [pageKey, screens.length])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const selectedScreens = useMemo(
    () => screens.filter((s) => selectedSet.has(s.id)),
    [screens, selectedSet],
  )

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    let debounceTimer: ReturnType<typeof setTimeout> | null = null
    const applySize = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        viewportRectRef.current = {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        }
        setViewportSize((prev) =>
          Math.abs(prev.width - rect.width) < 0.5 && Math.abs(prev.height - rect.height) < 0.5
            ? prev
            : { width: rect.width, height: rect.height },
        )
      }
    }
    const scheduleSize = () => {
      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        applySize()
      }, 120)
    }
    applySize()
    const observer = new ResizeObserver(scheduleSize)
    observer.observe(el)
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer)
      observer.disconnect()
    }
  }, [])

  const fitView = useCallback(
    (onlySelected: boolean) => {
      const list = onlySelected
        ? screensRef.current.filter((s) => selectedIdsRef.current.includes(s.id))
        : screensRef.current
      const bounds = getScreensBoundingBox(
        list.length > 0 ? list : screensRef.current,
        layoutRef.current,
      )
      const rect = viewportRef.current?.getBoundingClientRect()
      const vw = rect && rect.width > 0 ? rect.width : viewportSize.width
      const vh = rect && rect.height > 0 ? rect.height : viewportSize.height
      commitCameraNow(fitBoundsToViewport(bounds, vw, vh, 72))
    },
    [commitCameraNow, viewportSize.height, viewportSize.width],
  )

  useEffect(() => {
    if (screens.length === 0) return
    if (fittedPageKeyRef.current === pageKey) return
    fittedPageKeyRef.current = pageKey
    const bounds = getScreensBoundingBox(screens, layout)
    commitCameraNow(fitBoundsToViewport(bounds, viewportSize.width, viewportSize.height, 72))
  }, [commitCameraNow, layout, pageKey, screens, viewportSize.height, viewportSize.width])

  useEffect(() => {
    if (!focusRequest) return
    const target = screensRef.current.find((s) => s.id === focusRequest.screenId)
    if (!target) return
    const rect = getScreenRect(target, layoutRef.current)
    commitCameraNow(fitBoundsToViewport(rect, viewportSize.width, viewportSize.height, 96))
  }, [commitCameraNow, focusRequest, viewportSize.height, viewportSize.width])

  const zoomAtCenter = useCallback(
    (nextZoom: number) => {
      const rect = viewportRef.current?.getBoundingClientRect()
      const vw = rect && rect.width > 0 ? rect.width : viewportSize.width
      const vh = rect && rect.height > 0 ? rect.height : viewportSize.height
      const anchor = { x: vw / 2, y: vh / 2 }
      commitCameraNow((prev) => zoomAroundPoint(prev, nextZoom, anchor))
    },
    [commitCameraNow, viewportSize.height, viewportSize.width],
  )

  const handleZoomIn = useCallback(() => {
    zoomAtCenter(cameraRef.current.zoom * 1.25)
  }, [zoomAtCenter])

  const handleZoomOut = useCallback(() => {
    zoomAtCenter(cameraRef.current.zoom / 1.25)
  }, [zoomAtCenter])

  const handleResetZoom = useCallback(() => {
    zoomAtCenter(1)
  }, [zoomAtCenter])

  const handleTidyUp = useCallback(
    (onlySelected: boolean) => {
      const targetIds =
        onlySelected && selectedIdsRef.current.length > 1
          ? selectedIdsRef.current
          : undefined
      const nextLayout = tidyUpLayout(screensRef.current, layoutRef.current, targetIds)
      onLayoutChange(nextLayout, true)
    },
    [onLayoutChange],
  )

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isModalOpen) return
      if (pendingDeleteIds) {
        if (event.key === 'Escape') {
          event.preventDefault()
          setPendingDeleteIds(null)
        }
        return
      }
      if (isEditableTarget(event.target)) return

      if (event.code === 'Space' && !event.repeat) {
        event.preventDefault()
        setSpacePressed(true)
        return
      }
      if (event.key === 'Escape') {
        if (contextMenu) {
          setContextMenu(null)
        } else if (selectedLayerRef.current) {
          onClearLayerSelection()
        } else if (selectedIdsRef.current.length > 0) {
          onSelectedIdsChange([])
        }
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedLayerRef.current) {
          if (!selectedLayerRef.current.fromInclude && onDeleteSelectedLayer) {
            event.preventDefault()
            onDeleteSelectedLayer()
          }
          return
        }
        if (selectedIdsRef.current.length === 1) {
          event.preventDefault()
          onDeleteScreens(selectedIdsRef.current)
          onSelectedIdsChange([])
          return
        }
        if (selectedIdsRef.current.length > 1) {
          event.preventDefault()
          setPendingDeleteIds([...selectedIdsRef.current])
          return
        }
      }

      if (event.key === '0') {
        event.preventDefault()
        fitView(false)
      } else if (event.key === '1') {
        event.preventDefault()
        handleResetZoom()
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault()
        handleZoomIn()
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault()
        handleZoomOut()
      }
    }

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        setSpacePressed(false)
      }
    }

    const handleWindowBlur = () => setSpacePressed(false)

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleWindowBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleWindowBlur)
    }
  }, [
    contextMenu,
    fitView,
    handleResetZoom,
    handleZoomIn,
    handleZoomOut,
    isModalOpen,
    onClearLayerSelection,
    onDeleteScreens,
    onDeleteSelectedLayer,
    onSelectedIdsChange,
    pendingDeleteIds,
  ])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      // Refresh viewport rect only once at the start of a new gesture (avoids forced reflow mid-zoom)
      if (!isDomInteractingRef.current) {
        const r = el.getBoundingClientRect()
        if (r.width > 0 && r.height > 0) {
          viewportRectRef.current = { left: r.left, top: r.top, width: r.width, height: r.height }
        }
      }
      const rect = viewportRectRef.current
      const cursor = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      }

      if (!event.ctrlKey && Math.abs(event.deltaX) > 0 && event.deltaMode === 0) {
        const dx = event.deltaX
        const dy = event.deltaY
        scheduleCameraUpdate(
          (prev) => ({
            ...prev,
            x: prev.x - dx,
            y: prev.y - dy,
          }),
          220,
        )
        return
      }

      // Distinguish trackpad pinch (ctrlKey + small pixel delta) from mouse Ctrl+wheel (large discrete delta)
      const isTrackpadPinch =
        event.ctrlKey && event.deltaMode === 0 && Math.abs(event.deltaY) < 50
      const clampedDelta = Math.max(-180, Math.min(180, event.deltaY))
      const intensity = isTrackpadPinch ? 0.008 : 0.0014
      const factor = Math.exp(-clampedDelta * intensity)
      scheduleCameraUpdate((prev) => zoomAroundPoint(prev, prev.zoom * factor, cursor), 220)
    }

    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [scheduleCameraUpdate])

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      const pan = panSessionRef.current
      if (pan) {
        const dx = event.clientX - pan.startClientX
        const dy = event.clientY - pan.startClientY
        if (!pan.moved && Math.hypot(dx, dy) > 4) {
          pan.moved = true
          setIsPanning(true)
          setContextMenu(null)
        }
        if (pan.moved || pan.button !== 2) {
          const nextX = pan.startCamera.x + dx
          const nextY = pan.startCamera.y + dy
          const startCam = pan.startCamera
          scheduleCameraUpdate(() => ({
            ...startCam,
            x: nextX,
            y: nextY,
          }))
        }
        return
      }

      const drag = dragSessionRef.current
      if (drag) {
        const rawDx = event.clientX - drag.startClientX
        const rawDy = event.clientY - drag.startClientY
        if (!drag.moved && Math.hypot(rawDx, rawDy) > 2) {
          drag.moved = true
          setIsDraggingArtboard(true)
        }
        if (!drag.moved) return

        const cam = cameraRef.current
        let worldDx = rawDx / cam.zoom
        let worldDy = rawDy / cam.zoom

        let nextGuides: SnapGuide[] = []
        if (!event.altKey) {
          const movingSet = new Set(drag.screenIds)
          const staticRects: Rect[] = []
          let minX = Infinity
          let minY = Infinity
          let maxX = -Infinity
          let maxY = -Infinity

          for (const screen of screensRef.current) {
            if (movingSet.has(screen.id)) {
              const initPos = drag.initialPositions[screen.id] ?? { x: 0, y: 0 }
              const nx = initPos.x + worldDx
              const ny = initPos.y + worldDy
              minX = Math.min(minX, nx)
              minY = Math.min(minY, ny)
              maxX = Math.max(maxX, nx + screen.width)
              maxY = Math.max(maxY, ny + screen.height)
            } else {
              staticRects.push(getScreenRect(screen, layoutRef.current))
            }
          }

          if (staticRects.length > 0 && Number.isFinite(minX)) {
            const movingBounds: Rect = {
              x: minX,
              y: minY,
              width: maxX - minX,
              height: maxY - minY,
            }
            const snap = computeSnapDelta(movingBounds, staticRects, 8 / cam.zoom)
            worldDx += snap.dx
            worldDy += snap.dy
            nextGuides = snap.guides
          }
        }

        const nextOverride: Record<string, ArtboardPosition> = {}
        for (const id of drag.screenIds) {
          const initPos = drag.initialPositions[id]
          if (!initPos) continue
          nextOverride[id] = {
            x: Math.round(initPos.x + worldDx),
            y: Math.round(initPos.y + worldDy),
          }
        }
        pendingDragRef.current = { positions: nextOverride, guides: nextGuides }
        dragPositionsRef.current = nextOverride
        if (!dragRafRef.current) {
          dragRafRef.current = requestAnimationFrame(() => {
            dragRafRef.current = 0
            const payload = pendingDragRef.current
            pendingDragRef.current = null
            if (payload) {
              setDragPositions(payload.positions)
              setSnapGuides(payload.guides)
            }
          })
        }
        return
      }

      const marquee = marqueeSessionRef.current
      if (marquee && viewportRef.current) {
        const rect = viewportRef.current.getBoundingClientRect()
        const currentScreen = {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        }
        marquee.effectiveAdditive =
          marquee.additive || isMultiSelectModifier(event, selectionStyleRef.current)

        if (
          !marquee.moved &&
          Math.hypot(
            currentScreen.x - marquee.startScreen.x,
            currentScreen.y - marquee.startScreen.y,
          ) > 3
        ) {
          marquee.moved = true
          onClearLayerSelection()
        }
        marquee.currentScreen = currentScreen
        if (!marquee.moved) return

        const computeMarqueePayload = (cam: CameraState, vpWidth: number, vpHeight: number) => {
          const rawStart = worldToScreen(marquee.startWorld, cam)
          const clampedStart = {
            x: Math.max(0, Math.min(vpWidth, rawStart.x)),
            y: Math.max(0, Math.min(vpHeight, rawStart.y)),
          }
          const clampedEnd = {
            x: Math.max(0, Math.min(vpWidth, marquee.currentScreen.x)),
            y: Math.max(0, Math.min(vpHeight, marquee.currentScreen.y)),
          }
          const screenBox = normalizeRect(clampedStart, clampedEnd)
          const worldEnd = screenToWorld(marquee.currentScreen, cam)
          const worldBox = normalizeRect(marquee.startWorld, worldEnd)
          const hits = findIntersectingScreens(worldBox, screensRef.current, layoutRef.current)
          const nextIds = marquee.effectiveAdditive
            ? Array.from(new Set([...marquee.baseSelection, ...hits]))
            : hits
          return { rect: screenBox, ids: nextIds }
        }

        const applyMarqueePayload = (payload: { rect: Rect; ids: string[] }) => {
          setMarqueeRect(payload.rect)
          const prevIds = selectedIdsRef.current
          const changed =
            prevIds.length !== payload.ids.length ||
            payload.ids.some((id, idx) => prevIds[idx] !== id)
          if (changed) {
            onSelectedIdsChange(payload.ids)
          }
        }

        pendingMarqueeRef.current = computeMarqueePayload(cameraRef.current, rect.width, rect.height)
        if (!marqueeRafRef.current) {
          marqueeRafRef.current = requestAnimationFrame(() => {
            marqueeRafRef.current = 0
            const payload = pendingMarqueeRef.current
            pendingMarqueeRef.current = null
            if (payload) applyMarqueePayload(payload)
          })
        }

        // Auto-pan canvas smoothly when dragging marquee near/past viewport edges
        const EDGE_ZONE = 56
        const MAX_SPEED_PX_PER_SEC = 980
        const getEdgeDelta = (cur: Point, vpW: number, vpH: number, dtSec: number) => {
          let vx = 0
          let vy = 0
          if (cur.x < EDGE_ZONE) {
            const strength = Math.min(1.35, (EDGE_ZONE - cur.x) / EDGE_ZONE)
            vx = MAX_SPEED_PX_PER_SEC * strength * dtSec
          } else if (cur.x > vpW - EDGE_ZONE) {
            const strength = Math.min(1.35, (cur.x - (vpW - EDGE_ZONE)) / EDGE_ZONE)
            vx = -MAX_SPEED_PX_PER_SEC * strength * dtSec
          }
          if (cur.y < EDGE_ZONE) {
            const strength = Math.min(1.35, (EDGE_ZONE - cur.y) / EDGE_ZONE)
            vy = MAX_SPEED_PX_PER_SEC * strength * dtSec
          } else if (cur.y > vpH - EDGE_ZONE) {
            const strength = Math.min(1.35, (cur.y - (vpH - EDGE_ZONE)) / EDGE_ZONE)
            vy = -MAX_SPEED_PX_PER_SEC * strength * dtSec
          }
          return { vx, vy }
        }

        const initialCheck = getEdgeDelta(marquee.currentScreen, rect.width, rect.height, 0.016)
        if ((initialCheck.vx !== 0 || initialCheck.vy !== 0) && !marqueeEdgeRafRef.current) {
          marqueeEdgeLastTsRef.current = performance.now()
          const stepEdgeScroll = (now: number) => {
            const active = marqueeSessionRef.current
            const vp = viewportRef.current
            if (!active || !active.moved || !vp) {
              marqueeEdgeRafRef.current = 0
              return
            }
            const dtSec = Math.min(0.05, Math.max(0.004, (now - marqueeEdgeLastTsRef.current) / 1000))
            marqueeEdgeLastTsRef.current = now
            const vpRect = vp.getBoundingClientRect()
            const { vx, vy } = getEdgeDelta(active.currentScreen, vpRect.width, vpRect.height, dtSec)
            if (vx === 0 && vy === 0) {
              marqueeEdgeRafRef.current = 0
              return
            }
            const prevCam = cameraRef.current
            const nextCam: CameraState = {
              ...prevCam,
              x: prevCam.x + vx,
              y: prevCam.y + vy,
            }
            cameraRef.current = nextCam
            pendingCameraRef.current = nextCam
            isDomInteractingRef.current = true
            applyCameraToDom(nextCam, true)
            const payload = computeMarqueePayload(nextCam, vpRect.width, vpRect.height)
            pendingMarqueeRef.current = null
            applyMarqueePayload(payload)
            marqueeEdgeRafRef.current = requestAnimationFrame(stepEdgeScroll)
          }
          marqueeEdgeRafRef.current = requestAnimationFrame(stepEdgeScroll)
        }
      }
    }

    const handleMouseUp = (event: MouseEvent) => {
      const pan = panSessionRef.current
      if (pan) {
        panSessionRef.current = null
        setIsPanning(false)
        if (pan.moved || isDomInteractingRef.current) {
          settleCameraToReact()
        }

        if (pan.button === 2 && !pan.moved) {
          if (pan.targetScreenId && !selectedIdsRef.current.includes(pan.targetScreenId)) {
            onClearLayerSelection()
            onSelectedIdsChange([pan.targetScreenId])
          }
          setContextMenu({
            x: event.clientX,
            y: event.clientY,
            targetScreenId: pan.targetScreenId,
          })
        }
        return
      }

      const drag = dragSessionRef.current
      if (drag) {
        dragSessionRef.current = null
        if (dragRafRef.current) {
          cancelAnimationFrame(dragRafRef.current)
          dragRafRef.current = 0
        }
        const finalOverride = pendingDragRef.current?.positions ?? dragPositionsRef.current
        pendingDragRef.current = null
        dragPositionsRef.current = null
        setIsDraggingArtboard(false)
        setDragPositions(null)
        setSnapGuides([])
        if (drag.moved && finalOverride) {
          onLayoutChange({ ...layoutRef.current, ...finalOverride }, true)
        }
        return
      }

      const marquee = marqueeSessionRef.current
      if (marquee) {
        marqueeSessionRef.current = null
        if (marqueeRafRef.current) {
          cancelAnimationFrame(marqueeRafRef.current)
          marqueeRafRef.current = 0
        }
        if (marqueeEdgeRafRef.current) {
          cancelAnimationFrame(marqueeEdgeRafRef.current)
          marqueeEdgeRafRef.current = 0
        }
        const pendingMarquee = pendingMarqueeRef.current
        pendingMarqueeRef.current = null
        const finalAdditive =
          marquee.effectiveAdditive || isMultiSelectModifier(event, selectionStyleRef.current)
        if (marquee.moved && finalAdditive && !marquee.effectiveAdditive) {
          const worldEnd = screenToWorld(marquee.currentScreen, cameraRef.current)
          const worldBox = normalizeRect(marquee.startWorld, worldEnd)
          const hits = findIntersectingScreens(worldBox, screensRef.current, layoutRef.current)
          const merged = Array.from(new Set([...marquee.baseSelection, ...hits]))
          onSelectedIdsChange(merged)
        } else if (pendingMarquee) {
          const prevIds = selectedIdsRef.current
          const changed =
            prevIds.length !== pendingMarquee.ids.length ||
            pendingMarquee.ids.some((id, idx) => prevIds[idx] !== id)
          if (changed) {
            onSelectedIdsChange(pendingMarquee.ids)
          }
        }
        setMarqueeRect(null)
        if (isDomInteractingRef.current) {
          settleCameraToReact()
        }
        if (!marquee.moved && !finalAdditive) {
          onClearLayerSelection()
          if (selectedIdsRef.current.length > 0) {
            onSelectedIdsChange([])
          }
        }
      }
    }

    const handleBlur = () => {
      if (marqueeEdgeRafRef.current) {
        cancelAnimationFrame(marqueeEdgeRafRef.current)
        marqueeEdgeRafRef.current = 0
      }
      if (marqueeSessionRef.current) {
        marqueeSessionRef.current = null
        pendingMarqueeRef.current = null
        setMarqueeRect(null)
      }
      if (panSessionRef.current) {
        panSessionRef.current = null
        setIsPanning(false)
      }
      if (isDomInteractingRef.current) {
        settleCameraToReact()
      }
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [
    applyCameraToDom,
    onClearLayerSelection,
    onLayoutChange,
    onSelectedIdsChange,
    scheduleCameraUpdate,
    settleCameraToReact,
  ])

  const startPan = useCallback(
    (event: React.MouseEvent, targetScreenId: string | null) => {
      panSessionRef.current = {
        button: event.button,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startCamera: cameraRef.current,
        moved: false,
        targetScreenId,
      }
      if (event.button !== 2) {
        setIsPanning(true)
        setContextMenu(null)
      }
    },
    [],
  )

  const handleViewportMouseDown = useCallback(
    (event: React.MouseEvent) => {
      setContextMenu(null)
      if (event.button === 2 || event.button === 1 || (event.button === 0 && spacePressed)) {
        event.preventDefault()
        startPan(event, null)
        return
      }

      if (event.button === 0 && viewportRef.current) {
        const rect = viewportRef.current.getBoundingClientRect()
        const startScreen = {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        }
        const isAdd = isMultiSelectModifier(event, selectionStyle)
        marqueeSessionRef.current = {
          startScreen,
          startWorld: screenToWorld(startScreen, cameraRef.current),
          currentScreen: startScreen,
          additive: isAdd,
          effectiveAdditive: isAdd,
          baseSelection: selectedIdsRef.current,
          moved: false,
        }
      }
    },
    [selectionStyle, spacePressed, startPan],
  )

  const toggleScreenSelection = useCallback(
    (screenId: string) => {
      onClearLayerSelection()
      const current = selectedIdsRef.current
      if (current.includes(screenId)) {
        onSelectedIdsChange(current.filter((id) => id !== screenId))
      } else {
        onSelectedIdsChange([...current, screenId])
      }
    },
    [onClearLayerSelection, onSelectedIdsChange],
  )

  const handleArtboardHeaderMouseDown = useCallback(
    (event: React.MouseEvent, screen: ScreenInfo) => {
      event.stopPropagation()
      setContextMenu(null)

      if (event.button === 2 || event.button === 1 || (event.button === 0 && spacePressed)) {
        event.preventDefault()
        startPan(event, screen.id)
        return
      }

      if (event.button !== 0) return

      if (isMultiSelectModifier(event, selectionStyle)) {
        toggleScreenSelection(screen.id)
        return
      }

      onClearLayerSelection()
      let groupIds: string[]
      if (selectedIdsRef.current.includes(screen.id)) {
        groupIds = selectedIdsRef.current
      } else {
        groupIds = [screen.id]
        onSelectedIdsChange(groupIds)
      }

      const initialPositions: Record<string, { x: number; y: number }> = {}
      for (const id of groupIds) {
        initialPositions[id] = layoutRef.current[id] ?? { x: 0, y: 0 }
      }

      dragSessionRef.current = {
        screenIds: groupIds,
        startClientX: event.clientX,
        startClientY: event.clientY,
        initialPositions,
        moved: false,
      }
    },
    [
      onClearLayerSelection,
      onSelectedIdsChange,
      selectionStyle,
      spacePressed,
      startPan,
      toggleScreenSelection,
    ],
  )

  const computeLocalPoint = (event: React.MouseEvent, screen: ScreenInfo): Point => {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * screen.width : 0
    const y = rect.height > 0 ? ((event.clientY - rect.top) / rect.height) * screen.height : 0
    return { x, y }
  }

  const handleArtboardSurfaceMouseDown = useCallback(
    (event: React.MouseEvent, screen: ScreenInfo) => {
      event.stopPropagation()
      setContextMenu(null)

      if (event.button === 2 || event.button === 1 || (event.button === 0 && spacePressed)) {
        event.preventDefault()
        startPan(event, screen.id)
        return
      }

      if (event.button !== 0) return

      if (isDeepSelectModifier(event, selectionStyle)) {
        const pt = computeLocalPoint(event, screen)
        onDeepSelectLayer(screen.id, pt.x, pt.y)
        return
      }

      if (isMultiSelectModifier(event, selectionStyle)) {
        toggleScreenSelection(screen.id)
      } else {
        onClearLayerSelection()
        onSelectedIdsChange([screen.id])
      }
    },
    [
      onClearLayerSelection,
      onDeepSelectLayer,
      onSelectedIdsChange,
      selectionStyle,
      spacePressed,
      startPan,
      toggleScreenSelection,
    ],
  )

  const handleArtboardSurfaceDoubleClick = useCallback(
    (event: React.MouseEvent, screen: ScreenInfo) => {
      event.stopPropagation()
      const pt = computeLocalPoint(event, screen)
      onDeepSelectLayer(screen.id, pt.x, pt.y, true)
    },
    [onDeepSelectLayer],
  )

  const gridStyle = useMemo(() => {
    const step = computeGridStep(camera.zoom)
    lastGridStepRef.current = step
    const modX = (((camera.x % step) + step) % step) - step
    const modY = (((camera.y % step) + step) % step) - step
    return {
      backgroundSize: `${step.toFixed(2)}px ${step.toFixed(2)}px`,
      transform: `translate3d(${modX.toFixed(2)}px, ${modY.toFixed(2)}px, 0)`,
    }
  }, [camera.x, camera.y, camera.zoom])

  const handleFitAll = useCallback(() => fitView(false), [fitView])
  const handleTidySelection = useCallback(() => handleTidyUp(true), [handleTidyUp])
  const handleTidyContextual = useCallback(
    () => handleTidyUp(selectedIdsRef.current.length > 1),
    [handleTidyUp],
  )

  const screenRectsMeta = useMemo(() => {
    const MAX_KEEP_ALIVE_FRAMES = 48
    const viewCenterX = viewportSize.width / 2
    const viewCenterY = viewportSize.height / 2

    const items = screens.map((screen) => {
      const pos = dragPositions?.[screen.id] ?? layout[screen.id] ?? { x: 0, y: 0 }
      const rect: Rect = {
        x: pos.x,
        y: pos.y,
        width: screen.width,
        height: screen.height,
      }
      const visible = isRectInViewport(
        rect,
        camera,
        viewportSize.width,
        viewportSize.height,
        640,
      )
      const screenX = pos.x * camera.zoom + camera.x
      const screenY = pos.y * camera.zoom + camera.y
      const screenW = screen.width * camera.zoom
      const screenH = screen.height * camera.zoom
      const distSq =
        (screenX + screenW / 2 - viewCenterX) ** 2 +
        (screenY + screenH / 2 - viewCenterY) ** 2
      return {
        screen,
        pos,
        visible,
        shouldMount: false,
        screenX,
        screenY,
        screenW,
        screenH,
        distSq,
      }
    })

    // Prioritize visible screens closest to viewport center within progressive rAF mount budget
    const visibleOrdered = items
      .filter((item) => item.visible)
      .sort((a, b) => a.distSq - b.distSq)
    const allowedVisible = new Set<string>()
    const budget = Math.max(1, mountedBudget)
    for (let i = 0; i < visibleOrdered.length && i < budget; i += 1) {
      const id = visibleOrdered[i].screen.id
      allowedVisible.add(id)
      retainSeqRef.current += 1
      retainedFramesRef.current.set(id, retainSeqRef.current)
    }

    // Keep recently loaded off-screen iframes alive up to MAX_KEEP_ALIVE_FRAMES so short panning
    // back and forth never destroys and reloads neighboring screens with skeleton flashes.
    const validIds = new Set(screens.map((s) => s.id))
    for (const id of [...retainedFramesRef.current.keys()]) {
      if (!validIds.has(id)) {
        retainedFramesRef.current.delete(id)
      }
    }
    const maxRetained = Math.max(MAX_KEEP_ALIVE_FRAMES, allowedVisible.size)
    if (retainedFramesRef.current.size > maxRetained) {
      const evictable = [...retainedFramesRef.current.entries()]
        .filter(([id]) => !allowedVisible.has(id))
        .sort((a, b) => a[1] - b[1])
      let excess = retainedFramesRef.current.size - maxRetained
      for (const [id] of evictable) {
        if (excess <= 0) break
        retainedFramesRef.current.delete(id)
        excess -= 1
      }
    }

    for (const item of items) {
      item.shouldMount = allowedVisible.has(item.screen.id) || retainedFramesRef.current.has(item.screen.id)
    }

    return items
  }, [camera, dragPositions, layout, mountedBudget, screens, viewportSize.height, viewportSize.width])

  const cursorClass = isPanning
    ? 'is-panning'
    : spacePressed
      ? 'is-space-pan'
      : isDraggingArtboard
        ? 'is-dragging'
        : ''

  return (
    <div
      ref={viewportRef}
      className={`canvas-viewport ${cursorClass}`}
      onMouseDown={handleViewportMouseDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div ref={gridLayerRef} className="canvas-grid-layer" style={gridStyle} aria-hidden="true" />

      {screens.length === 0 ? (
        <div className="canvas-empty-wrap" onMouseDown={(event) => event.stopPropagation()}>
          <div className="empty-page-card">
            <FileCode2 size={28} className="empty-page-icon" />
            <h2>{t('project.emptyPageTitle')}</h2>
            <p>{t('project.emptyPageDesc')}</p>
            {onOpenKickoffPrompt && (
              <div className="empty-page-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={onOpenKickoffPrompt}
                >
                  <Sparkles size={14} />
                  <span>{t('agentGuide.openKickoffBtn')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div
            ref={worldRef}
            className={`canvas-world ${isPanning || isDraggingArtboard || marqueeRect ? 'is-interacting' : ''}`}
            style={{
              transform: `translate(${camera.x.toFixed(2)}px, ${camera.y.toFixed(2)}px) scale(${camera.zoom})`,
            }}
          >
            {screenRectsMeta.map(({ screen, pos, shouldMount }) => {
              const isSelected = selectedSet.has(screen.id)
              const isHovered = hoveredScreenId === screen.id
              const screenHoveredLayer =
                hoveredLayer?.screenId === screen.id ? hoveredLayer : null
              const screenSelectedLayer =
                selectedLayer?.screenId === screen.id ? selectedLayer : null
              const frameZoom =
                isSelected || isHovered || screenHoveredLayer || screenSelectedLayer
                  ? camera.zoom
                  : 1
              return (
                <ArtboardFrame
                  key={screen.id}
                  screen={screen}
                  position={pos}
                  zoom={frameZoom}
                  isSelected={isSelected}
                  isHovered={isHovered}
                  isVisibleInViewport={shouldMount}
                  hoveredLayer={screenHoveredLayer}
                  selectedLayer={screenSelectedLayer}
                  isInlineEditing={inlineEditingScreenId === screen.id}
                  onRegisterIframe={onRegisterIframe}
                  onSurfaceMouseDown={handleArtboardSurfaceMouseDown}
                  onSurfaceDoubleClick={handleArtboardSurfaceDoubleClick}
                  onHoverChange={setHoveredScreenId}
                />
              )
            })}

            {snapGuides.map((guide, index) =>
              guide.axis === 'x' ? (
                <div
                  key={`x-${index}`}
                  className="snap-guide is-vertical"
                  style={{
                    left: `${guide.position}px`,
                    top: `${guide.start}px`,
                    height: `${Math.max(1, guide.end - guide.start)}px`,
                    width: `${Math.max(1, 1 / camera.zoom)}px`,
                  }}
                />
              ) : (
                <div
                  key={`y-${index}`}
                  className="snap-guide is-horizontal"
                  style={{
                    top: `${guide.position}px`,
                    left: `${guide.start}px`,
                    width: `${Math.max(1, guide.end - guide.start)}px`,
                    height: `${Math.max(1, 1 / camera.zoom)}px`,
                  }}
                />
              ),
            )}
          </div>

          <div ref={headersLayerRef} className="uf-artboard-headers-layer">
            {screenRectsMeta.map((item) => {
              if (!item.visible) return null
              const headerTop = item.screenY - 24
              const headerBottom = item.screenY - 2
              const headerLeft = item.screenX
              const headerRight = item.screenX + Math.max(46, item.screenW)

              let isCrowded = false
              for (const other of screenRectsMeta) {
                if (!other.visible || other.screen.id === item.screen.id) continue
                const otherLeft = other.screenX
                const otherRight = other.screenX + other.screenW
                const otherTop = other.screenY
                const otherBottom = other.screenY + other.screenH
                const horizOverlap = otherLeft < headerRight + 6 && otherRight > headerLeft - 6
                const vertOverlap = otherBottom > headerTop - 2 && otherTop < headerBottom
                if (horizOverlap && vertOverlap) {
                  isCrowded = true
                  break
                }
              }

              return (
                <ArtboardScreenHeader
                  key={item.screen.id}
                  screen={item.screen}
                  screenX={item.screenX}
                  screenY={item.screenY}
                  screenW={item.screenW}
                  isSelected={selectedSet.has(item.screen.id)}
                  isHovered={hoveredScreenId === item.screen.id}
                  isCrowded={isCrowded}
                  lintResult={lintReport?.byScreen[item.screen.id]}
                  isLintPending={Boolean(
                    lintReport?.isAuditing && !lintReport.byScreen[item.screen.id],
                  )}
                  onHeaderMouseDown={handleArtboardHeaderMouseDown}
                  onHoverChange={setHoveredScreenId}
                  onOpenLintPopover={handleOpenLintPopover}
                />
              )
            })}
          </div>
        </>
      )}

      {marqueeRect && (
        <div
          className="canvas-marquee"
          style={{
            left: `${marqueeRect.x}px`,
            top: `${marqueeRect.y}px`,
            width: `${marqueeRect.width}px`,
            height: `${marqueeRect.height}px`,
          }}
        />
      )}

      <SelectionBar
        selectedScreens={selectedScreens}
        selectedLayer={selectedLayer}
        isExporting={isExporting}
        onExportReadyMockup={onExportReadyMockup}
        onExportFormat={onExportFormat}
        onOpenZipModal={onOpenZipModal}
        onOpenPreview={onOpenPreview}
        onOpenHistory={onOpenHistory}
        onTidySelection={handleTidySelection}
      />

      <div onMouseDown={(event) => event.stopPropagation()}>
        <ZoomControls
          zoom={camera.zoom}
          zoomValueRef={zoomValueRef}
          selectionStyle={selectionStyle}
          hasSelection={selectedIds.length > 1}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onSetZoom={zoomAtCenter}
          onFitView={handleFitAll}
          onTidyUp={handleTidyContextual}
        />
      </div>

      {contextMenu && (
        <ContextMenu
          menu={contextMenu}
          selectedCount={selectedIds.length}
          onClose={() => setContextMenu(null)}
          onCopyPng={onCopyPng}
          onExportFormat={onExportFormat}
          onOpenZipModal={onOpenZipModal}
          onOpenPreview={onOpenPreview}
          onOpenHistory={onOpenHistory}
          onDuplicate={onDuplicateScreen}
          onTidyUp={handleTidyUp}
          onFitView={fitView}
          onResetZoom={handleResetZoom}
          onDeleteSelected={() => {
            if (selectedIds.length === 1) {
              onDeleteScreens(selectedIds)
              onSelectedIdsChange([])
            } else if (selectedIds.length > 1) {
              setPendingDeleteIds([...selectedIds])
            }
          }}
        />
      )}

      {pendingDeleteIds && pendingDeleteIds.length > 0 && (
        <div
          className="uf-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t('canvas.confirmDeleteTitle')}
          onMouseDown={(event) => {
            event.stopPropagation()
            if (event.target === event.currentTarget) setPendingDeleteIds(null)
          }}
        >
          <div className="uf-modal-card uf-modal-card-confirm">
            <header className="uf-modal-header">
              <div className="uf-modal-title-block">
                <h2 className="uf-modal-title">{t('canvas.confirmDeleteTitle')}</h2>
                <p className="uf-modal-subtitle">
                  {t('canvas.confirmDeleteDesc', { count: pendingDeleteIds.length })}
                </p>
              </div>
            </header>
            <footer className="uf-modal-footer">
              <span className="uf-field-hint" />
              <div className="uf-modal-footer-actions">
                <button
                  type="button"
                  className="uf-btn-secondary"
                  onClick={() => setPendingDeleteIds(null)}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  className="uf-btn-primary"
                  onClick={() => {
                    const ids = pendingDeleteIds
                    setPendingDeleteIds(null)
                    onDeleteScreens(ids)
                    onSelectedIdsChange([])
                  }}
                >
                  {t('canvas.confirmDeleteBtn', { count: pendingDeleteIds.length })}
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}

      {lintPopover && lintReport?.byScreen[lintPopover.screenId] && (
        <LintPopover
          popover={lintPopover}
          result={lintReport.byScreen[lintPopover.screenId]}
          onSelectIssue={(screenId, issue) => {
            onSelectLintIssue?.(screenId, issue)
            setLintPopover(null)
          }}
          onCopyForAi={(markdown) => {
            onCopyText?.(markdown)
            setLintPopover(null)
          }}
          onRerunScreen={(screenId) => onRerunScreenAudit?.(screenId)}
          onClose={() => setLintPopover(null)}
        />
      )}
    </div>
  )
}
