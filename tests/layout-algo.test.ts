import { describe, expect, it } from 'vitest'
import {
  computeSnapDelta,
  findIntersectingScreens,
  fitBoundsToViewport,
  getScreensBoundingBox,
  isRectInViewport,
  normalizeRect,
  screenToWorld,
  tidyUpLayout,
  zoomAroundPoint,
} from '../src/shared/layout-algo'
import type { LayoutMap, ScreenInfo } from '../src/shared/types'

function makeScreen(
  id: string,
  width: number,
  height: number,
  device: ScreenInfo['device'],
): ScreenInfo {
  return {
    id,
    pageSlug: 'page-1',
    fileName: `${id}.html`,
    relativePath: `pages/page-1/${id}.html`,
    title: id,
    width,
    height,
    device,
    url: `http://127.0.0.1:9999/tok/${id}.html`,
    updatedAt: 1,
  }
}

describe('layout-algo', () => {
  it('keeps cursor world anchor fixed when zooming around a screen point', () => {
    const start = { x: 100, y: 50, zoom: 1 }
    const anchor = { x: 350, y: 220 }
    const worldBefore = screenToWorld(anchor, start)
    const zoomed = zoomAroundPoint(start, 2, anchor)
    const worldAfter = screenToWorld(anchor, zoomed)

    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 5)
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 5)
    expect(zoomed.zoom).toBe(2)
  })

  it('finds all artboards intersecting a marquee box (including right-to-left drags)', () => {
    const screens = [
      makeScreen('a', 400, 300, 'mobile'),
      makeScreen('b', 400, 300, 'mobile'),
      makeScreen('c', 400, 300, 'mobile'),
    ]
    const layout: LayoutMap = {
      a: { x: 0, y: 0 },
      b: { x: 500, y: 0 },
      c: { x: 1200, y: 600 },
    }

    const marquee = normalizeRect({ x: 600, y: 200 }, { x: 200, y: -50 })
    const hits = findIntersectingScreens(marquee, screens, layout)
    expect(hits).toEqual(['a', 'b'])
  })

  it('arranges screens neatly by device group and supports partial selection tidy-up', () => {
    const screens = [
      makeScreen('desk-1', 1440, 900, 'desktop'),
      makeScreen('desk-2', 1440, 900, 'desktop'),
      makeScreen('mob-1', 390, 844, 'mobile'),
      makeScreen('mob-2', 390, 844, 'mobile'),
    ]
    const messy: LayoutMap = {
      'desk-1': { x: 920, y: 140 },
      'desk-2': { x: 15, y: 40 },
      'mob-1': { x: 2000, y: 500 },
      'mob-2': { x: 1700, y: 510 },
    }

    const fullTidy = tidyUpLayout(screens, messy)
    expect(fullTidy['desk-2']).toEqual({ x: 0, y: 0 })
    expect(fullTidy['desk-1']).toEqual({ x: 1580, y: 0 })
    // Mobile group placed below desktop row (900 + 280 = 1180)
    expect(fullTidy['mob-2']).toEqual({ x: 0, y: 1180 })
    expect(fullTidy['mob-1']).toEqual({ x: 530, y: 1180 })

    // Tidy only mobile subset: desktop screens remain untouched, mobile aligns relative to its origin (1700, 500)
    const partialTidy = tidyUpLayout(screens, messy, ['mob-1', 'mob-2'])
    expect(partialTidy['desk-1']).toEqual(messy['desk-1'])
    expect(partialTidy['desk-2']).toEqual(messy['desk-2'])
    expect(partialTidy['mob-2']).toEqual({ x: 1700, y: 500 })
    expect(partialTidy['mob-1']).toEqual({ x: 2230, y: 500 })
  })

  it('fits screens bounding box into viewport and virtualizes off-screen artboards', () => {
    const screens = [
      makeScreen('s1', 1440, 900, 'desktop'),
      makeScreen('s2', 1440, 900, 'desktop'),
    ]
    const layout: LayoutMap = {
      s1: { x: 0, y: 0 },
      s2: { x: 6000, y: 0 },
    }

    const bounds = getScreensBoundingBox(screens, layout)
    const cam = fitBoundsToViewport(bounds, 1200, 800, 60)
    expect(cam.zoom).toBeGreaterThanOrEqual(0.1)
    expect(cam.zoom).toBeLessThan(1)

    // At 100% zoom positioned at origin, s1 is visible and s2 at x=6000 is culled
    const zoomedIn = { x: 0, y: 0, zoom: 1 }
    expect(isRectInViewport({ x: 0, y: 0, width: 1440, height: 900 }, zoomedIn, 1200, 800, 200)).toBe(true)
    expect(isRectInViewport({ x: 6000, y: 0, width: 1440, height: 900 }, zoomedIn, 1200, 800, 200)).toBe(false)
  })

  it('computes alignment snap deltas and guides within threshold', () => {
    const moving = { x: 105, y: 204, width: 390, height: 844 }
    const staticRects = [{ x: 100, y: 200, width: 390, height: 844 }]
    const snap = computeSnapDelta(moving, staticRects, 8)
    expect(snap.dx).toBe(-5)
    expect(snap.dy).toBe(-4)
    expect(snap.guides).toHaveLength(2)
  })
})
