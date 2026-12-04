import type { ArtboardPosition, LayoutMap, ScreenInfo } from './types'

export interface CameraState {
  x: number
  y: number
  zoom: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Point {
  x: number
  y: number
}

export interface SnapGuide {
  axis: 'x' | 'y'
  position: number
  start: number
  end: number
}

export interface SnapResult {
  dx: number
  dy: number
  guides: SnapGuide[]
}

export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 4.0

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

export function screenToWorld(point: Point, camera: CameraState): Point {
  return {
    x: (point.x - camera.x) / camera.zoom,
    y: (point.y - camera.y) / camera.zoom,
  }
}

export function worldToScreen(point: Point, camera: CameraState): Point {
  return {
    x: point.x * camera.zoom + camera.x,
    y: point.y * camera.zoom + camera.y,
  }
}

export function zoomAroundPoint(
  camera: CameraState,
  nextZoomRaw: number,
  screenAnchor: Point,
): CameraState {
  const nextZoom = clampZoom(nextZoomRaw)
  if (Math.abs(nextZoom - camera.zoom) < 0.0001) return camera
  const worldBefore = screenToWorld(screenAnchor, camera)
  return {
    zoom: nextZoom,
    x: screenAnchor.x - worldBefore.x * nextZoom,
    y: screenAnchor.y - worldBefore.y * nextZoom,
  }
}

export function normalizeRect(start: Point, end: Point): Rect {
  const x = Math.min(start.x, end.x)
  const y = Math.min(start.y, end.y)
  return {
    x,
    y,
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  }
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  )
}

export function getScreenRect(screen: ScreenInfo, layout: LayoutMap): Rect {
  const pos: ArtboardPosition = layout[screen.id] ?? { x: 0, y: 0 }
  return {
    x: pos.x,
    y: pos.y,
    width: screen.width,
    height: screen.height,
  }
}

export function findIntersectingScreens(
  marqueeWorld: Rect,
  screens: ScreenInfo[],
  layout: LayoutMap,
): string[] {
  const matched: string[] = []
  for (const screen of screens) {
    if (rectsIntersect(marqueeWorld, getScreenRect(screen, layout))) {
      matched.push(screen.id)
    }
  }
  return matched
}

export function getScreensBoundingBox(screens: ScreenInfo[], layout: LayoutMap): Rect | null {
  if (screens.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const screen of screens) {
    const rect = getScreenRect(screen, layout)
    minX = Math.min(minX, rect.x)
    minY = Math.min(minY, rect.y)
    maxX = Math.max(maxX, rect.x + rect.width)
    maxY = Math.max(maxY, rect.y + rect.height)
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  }
}

export function fitBoundsToViewport(
  bounds: Rect | null,
  viewportWidth: number,
  viewportHeight: number,
  padding = 64,
): CameraState {
  if (!bounds || viewportWidth <= 0 || viewportHeight <= 0) {
    return { x: padding, y: padding, zoom: 1 }
  }

  const availW = Math.max(120, viewportWidth - padding * 2)
  const availH = Math.max(120, viewportHeight - padding * 2)
  const rawZoom = Math.min(availW / bounds.width, availH / bounds.height, 1)
  const zoom = clampZoom(rawZoom)

  const contentW = bounds.width * zoom
  const contentH = bounds.height * zoom
  const x = (viewportWidth - contentW) / 2 - bounds.x * zoom
  const y = (viewportHeight - contentH) / 2 - bounds.y * zoom

  return { x, y, zoom }
}

export function isRectInViewport(
  worldRect: Rect,
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number,
  marginScreenPx = 420,
): boolean {
  const topLeft = worldToScreen({ x: worldRect.x, y: worldRect.y }, camera)
  const bottomRight = worldToScreen(
    { x: worldRect.x + worldRect.width, y: worldRect.y + worldRect.height },
    camera,
  )

  return (
    bottomRight.x >= -marginScreenPx &&
    topLeft.x <= viewportWidth + marginScreenPx &&
    bottomRight.y >= -marginScreenPx &&
    topLeft.y <= viewportHeight + marginScreenPx
  )
}

export interface TidyOptions {
  gapX?: number
  gapY?: number
  groupGapY?: number
  maxRowWidth?: number
  groupByDevice?: boolean
}

export function tidyUpLayout(
  screens: ScreenInfo[],
  currentLayout: LayoutMap,
  targetIds?: string[],
  options: TidyOptions = {},
): LayoutMap {
  const gapX = options.gapX ?? 140
  const gapY = options.gapY ?? 200
  const groupGapY = options.groupGapY ?? 280
  const maxRowWidth = options.maxRowWidth ?? 5200
  const groupByDevice = options.groupByDevice ?? true

  const targetSet =
    targetIds && targetIds.length > 0 ? new Set(targetIds) : null
  const subset = targetSet
    ? screens.filter((screen) => targetSet.has(screen.id))
    : [...screens]

  if (subset.length === 0) return { ...currentLayout }

  let originX = 0
  let originY = 0
  if (targetSet) {
    const bounds = getScreensBoundingBox(subset, currentLayout)
    if (bounds) {
      originX = Math.round(bounds.x)
      originY = Math.round(bounds.y)
    }
  }

  const sortByPosition = (a: ScreenInfo, b: ScreenInfo) => {
    const posA = currentLayout[a.id] ?? { x: 0, y: 0 }
    const posB = currentLayout[b.id] ?? { x: 0, y: 0 }
    const rowDiff = Math.round(posA.y / 200) - Math.round(posB.y / 200)
    if (rowDiff !== 0) return rowDiff
    if (posA.x !== posB.x) return posA.x - posB.x
    return a.title.localeCompare(b.title, undefined, { numeric: true })
  }

  const groups: ScreenInfo[][] = []
  if (groupByDevice) {
    const desktop = subset.filter((s) => s.device === 'desktop').sort(sortByPosition)
    const tablet = subset.filter((s) => s.device === 'tablet').sort(sortByPosition)
    const mobile = subset.filter((s) => s.device === 'mobile').sort(sortByPosition)
    if (desktop.length > 0) groups.push(desktop)
    if (tablet.length > 0) groups.push(tablet)
    if (mobile.length > 0) groups.push(mobile)
  } else {
    groups.push([...subset].sort(sortByPosition))
  }

  const nextLayout: LayoutMap = { ...currentLayout }
  let cursorY = originY

  for (let groupIdx = 0; groupIdx < groups.length; groupIdx += 1) {
    const group = groups[groupIdx]
    let cursorX = originX
    let rowMaxHeight = 0

    for (const screen of group) {
      if (cursorX > originX && cursorX - originX + screen.width > maxRowWidth) {
        cursorX = originX
        cursorY += rowMaxHeight + gapY
        rowMaxHeight = 0
      }

      nextLayout[screen.id] = {
        x: Math.round(cursorX),
        y: Math.round(cursorY),
      }
      cursorX += screen.width + gapX
      rowMaxHeight = Math.max(rowMaxHeight, screen.height)
    }

    if (groupIdx < groups.length - 1) {
      cursorY += rowMaxHeight + groupGapY
    }
  }

  return nextLayout
}

export function computeSnapDelta(
  movingRect: Rect,
  staticRects: Rect[],
  thresholdWorld: number,
): SnapResult {
  let bestDx = 0
  let bestDistX = thresholdWorld + 1
  let snapGuideX: SnapGuide | null = null

  let bestDy = 0
  let bestDistY = thresholdWorld + 1
  let snapGuideY: SnapGuide | null = null

  const movingXEdges = [
    movingRect.x,
    movingRect.x + movingRect.width / 2,
    movingRect.x + movingRect.width,
  ]
  const movingYEdges = [
    movingRect.y,
    movingRect.y + movingRect.height / 2,
    movingRect.y + movingRect.height,
  ]

  for (const target of staticRects) {
    const targetXEdges = [target.x, target.x + target.width / 2, target.x + target.width]
    for (const mEdge of movingXEdges) {
      for (const tEdge of targetXEdges) {
        const diff = tEdge - mEdge
        const dist = Math.abs(diff)
        if (dist <= thresholdWorld && dist < bestDistX) {
          bestDistX = dist
          bestDx = diff
          snapGuideX = {
            axis: 'x',
            position: tEdge,
            start: Math.min(movingRect.y, target.y) - 24,
            end: Math.max(movingRect.y + movingRect.height, target.y + target.height) + 24,
          }
        }
      }
    }

    const targetYEdges = [target.y, target.y + target.height / 2, target.y + target.height]
    for (const mEdge of movingYEdges) {
      for (const tEdge of targetYEdges) {
        const diff = tEdge - mEdge
        const dist = Math.abs(diff)
        if (dist <= thresholdWorld && dist < bestDistY) {
          bestDistY = dist
          bestDy = diff
          snapGuideY = {
            axis: 'y',
            position: tEdge,
            start: Math.min(movingRect.x, target.x) - 24,
            end: Math.max(movingRect.x + movingRect.width, target.x + target.width) + 24,
          }
        }
      }
    }
  }

  const guides: SnapGuide[] = []
  if (snapGuideX) guides.push(snapGuideX)
  if (snapGuideY) guides.push(snapGuideY)

  return { dx: bestDx, dy: bestDy, guides }
}
