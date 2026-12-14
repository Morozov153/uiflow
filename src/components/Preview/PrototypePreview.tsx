import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Maximize,
  Monitor,
  Smartphone,
  Square,
  X,
} from 'lucide-react'
import { useI18n } from '../../i18n'
import type { ScreenInfo } from '../../shared/types'
import { SlidingSegmentedControl } from '../SlidingSegmentedControl'
import { WindowControls } from '../TopBar/WindowControls'

interface PrototypePreviewProps {
  screens: ScreenInfo[]
  initialScreenId: string
  isCopying?: boolean
  onCopyScreenshot?: (screenId: string) => void
  onMissingLink?: (href: string) => void
  onClose: () => void
}

type ScaleMode = 'fit' | 'actual'
type FrameMode = 'none' | 'device'

export function resolveRelativeScreenTarget(
  currentRelativePath: string,
  href: string,
  screens: ScreenInfo[],
): ScreenInfo | null {
  const cleanHref = href.split('#')[0].split('?')[0].trim()
  if (!cleanHref) return null

  const normalizedCurrent = currentRelativePath.replace(/\\/g, '/')
  const baseDir = normalizedCurrent.includes('/')
    ? normalizedCurrent.slice(0, normalizedCurrent.lastIndexOf('/'))
    : ''

  const joined = cleanHref.startsWith('/')
    ? cleanHref.slice(1)
    : baseDir
      ? `${baseDir}/${cleanHref}`
      : cleanHref

  const segments: string[] = []
  for (const part of joined.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      segments.pop()
    } else {
      segments.push(part)
    }
  }
  const resolved = segments.join('/').toLowerCase()

  const exact = screens.find((s) => s.relativePath.toLowerCase() === resolved)
  if (exact) return exact

  const baseName = cleanHref.split('/').pop()?.toLowerCase()
  if (baseName) {
    const byFileName = screens.find((s) => s.fileName.toLowerCase() === baseName)
    if (byFileName) return byFileName
  }

  return null
}

export function PrototypePreview({
  screens,
  initialScreenId,
  isCopying = false,
  onCopyScreenshot,
  onMissingLink,
  onClose,
}: PrototypePreviewProps) {
  const { t } = useI18n()
  const [history, setHistory] = useState<string[]>([initialScreenId])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [scaleMode, setScaleMode] = useState<ScaleMode>('fit')
  const [frameMode, setFrameMode] = useState<FrameMode>('device')
  const [stageSize, setStageSize] = useState({ width: 1200, height: 760 })
  const stageRef = useRef<HTMLDivElement | null>(null)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)

  const currentScreenId = history[historyIndex] ?? initialScreenId
  const currentScreen = useMemo(
    () => screens.find((s) => s.id === currentScreenId) ?? screens[0] ?? null,
    [currentScreenId, screens],
  )

  const navigateTo = useCallback(
    (targetId: string) => {
      if (targetId === currentScreenId) return
      setHistory((prev) => [...prev.slice(0, historyIndex + 1), targetId])
      setHistoryIndex((prev) => prev + 1)
    },
    [currentScreenId, historyIndex],
  )

  const goBack = useCallback(() => {
    setHistoryIndex((prev) => Math.max(0, prev - 1))
  }, [])

  const goForward = useCallback(() => {
    setHistoryIndex((prev) => Math.min(history.length - 1, prev + 1))
  }, [history.length])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const update = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height })
      }
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      } else if (event.altKey && event.key === 'ArrowLeft') {
        event.preventDefault()
        goBack()
      } else if (event.altKey && event.key === 'ArrowRight') {
        event.preventDefault()
        goForward()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [goBack, goForward, onClose])

  useEffect(() => {
    if (!currentScreen) return
    const handleMessage = (event: MessageEvent) => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) {
        return
      }
      const data = event.data
      if (
        !data ||
        data.source !== 'uiflow-bridge' ||
        data.type !== 'navigate' ||
        typeof data.href !== 'string'
      ) {
        return
      }
      const target = resolveRelativeScreenTarget(currentScreen.relativePath, data.href, screens)
      if (target) {
        navigateTo(target.id)
      } else {
        onMissingLink?.(data.href)
      }
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [currentScreen, navigateTo, onMissingLink, screens])

  if (!currentScreen) return null

  const extraW = frameMode === 'device' ? (currentScreen.device === 'mobile' ? 28 : 16) : 0
  const extraH = frameMode === 'device' ? (currentScreen.device === 'mobile' ? 56 : 44) : 0
  const totalW = currentScreen.width + extraW
  const totalH = currentScreen.height + extraH

  const fitScale = Math.min(
    1,
    Math.max(0.15, Math.min((stageSize.width - 48) / totalW, (stageSize.height - 48) / totalH)),
  )
  const effectiveScale = scaleMode === 'fit' ? fitScale : 1
  const iframeUrl = `${currentScreen.url}&uiflowPreview=1&v=${currentScreen.updatedAt}`

  return (
    <div className="preview-overlay" role="dialog" aria-modal="true" aria-label={t('preview.title')}>
      <header className="preview-topbar">
        <div className="preview-nav-group">
          <button
            type="button"
            className="icon-btn"
            disabled={historyIndex <= 0}
            title={t('preview.back')}
            aria-label={t('preview.back')}
            onClick={goBack}
          >
            <ArrowLeft size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={historyIndex >= history.length - 1}
            title={t('preview.forward')}
            aria-label={t('preview.forward')}
            onClick={goForward}
          >
            <ArrowRight size={15} />
          </button>

          <select
            className="preview-screen-select"
            aria-label={t('preview.selectScreen')}
            value={currentScreen.id}
            onChange={(event) => navigateTo(event.target.value)}
          >
            {screens.map((screen) => (
              <option key={screen.id} value={screen.id}>
                {screen.title} ({screen.width} × {screen.height})
              </option>
            ))}
          </select>
        </div>

        <div className="preview-controls-group">
          <SlidingSegmentedControl<ScaleMode>
            value={scaleMode}
            onChange={setScaleMode}
            ariaLabel={t('preview.scaleMode')}
            options={[
              {
                value: 'fit',
                label: (
                  <>
                    <Maximize size={13} />
                    <span>{t('preview.fit')}</span>
                  </>
                ),
              },
              { value: 'actual', label: <span>100%</span> },
            ]}
          />

          <SlidingSegmentedControl<FrameMode>
            value={frameMode}
            onChange={setFrameMode}
            ariaLabel={t('preview.frameMode')}
            options={[
              {
                value: 'none',
                label: (
                  <>
                    <Square size={13} />
                    <span>{t('preview.noFrame')}</span>
                  </>
                ),
              },
              {
                value: 'device',
                label: (
                  <>
                    {currentScreen.device === 'mobile' ? (
                      <Smartphone size={13} />
                    ) : (
                      <Monitor size={13} />
                    )}
                    <span>{t('preview.deviceFrame')}</span>
                  </>
                ),
              },
            ]}
          />

          {onCopyScreenshot && (
            <button
              type="button"
              className="uf-btn-secondary"
              disabled={isCopying}
              onClick={() => onCopyScreenshot(currentScreen.id)}
            >
              <Copy size={13} />
              <span>{t('selectionBar.copyPng')}</span>
            </button>
          )}

          <button
            type="button"
            className="uf-btn-secondary"
            title={`${t('common.close')} (Esc)`}
            onClick={onClose}
          >
            <X size={14} />
            <span>{t('common.close')}</span>
          </button>

          <span className="uf-topbar-sep" aria-hidden="true" />
          <WindowControls />
        </div>
      </header>

      <div ref={stageRef} className={`preview-stage ${scaleMode === 'actual' ? 'is-scrollable' : ''}`}>
        <div
          className="preview-scale-box"
          style={{
            width: `${Math.round(totalW * effectiveScale)}px`,
            height: `${Math.round(totalH * effectiveScale)}px`,
          }}
        >
          <div
            className={`preview-device-shell ${
              frameMode === 'device' ? `is-frame-${currentScreen.device}` : 'is-frameless'
            }`}
            style={{
              width: `${totalW}px`,
              height: `${totalH}px`,
              transform: `scale(${effectiveScale})`,
            }}
          >
            {frameMode === 'device' && currentScreen.device === 'desktop' && (
              <div className="device-browser-chrome" aria-hidden="true">
                <span className="chrome-dot" />
                <span className="chrome-dot" />
                <span className="chrome-dot" />
                <span className="chrome-address">{currentScreen.relativePath}</span>
              </div>
            )}

            {frameMode === 'device' && currentScreen.device === 'mobile' && (
              <div className="device-mobile-notch" aria-hidden="true">
                <span className="mobile-speaker" />
              </div>
            )}

            <div
              className="preview-iframe-wrap"
              style={{
                width: `${currentScreen.width}px`,
                height: `${currentScreen.height}px`,
              }}
            >
              <iframe
                ref={iframeRef}
                key={iframeUrl}
                className="preview-iframe"
                src={iframeUrl}
                title={currentScreen.title}
                width={currentScreen.width}
                height={currentScreen.height}
                sandbox="allow-scripts allow-same-origin allow-forms"
              />
            </div>

            {frameMode === 'device' && currentScreen.device === 'mobile' && (
              <div className="device-mobile-bar" aria-hidden="true">
                <span className="mobile-home-indicator" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
