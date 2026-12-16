import React, { memo, useCallback, useMemo, useState } from 'react'
import { useI18n } from '../../i18n'
import type {
  ArtboardPosition,
  ScreenInfo,
  ScreenLintResult,
  SelectedLayerRef,
} from '../../shared/types'
import { SelectionOverlay } from './SelectionOverlay'

interface ArtboardFrameProps {
  screen: ScreenInfo
  position: ArtboardPosition
  zoom: number
  isSelected: boolean
  isHovered: boolean
  isVisibleInViewport: boolean
  hoveredLayer: SelectedLayerRef | null
  selectedLayer: SelectedLayerRef | null
  isInlineEditing: boolean
  onRegisterIframe: (screenId: string, iframe: HTMLIFrameElement | null) => void
  onSurfaceMouseDown: (event: React.MouseEvent, screen: ScreenInfo) => void
  onSurfaceDoubleClick: (event: React.MouseEvent, screen: ScreenInfo) => void
  onHoverChange: (screenId: string | null) => void
}

export interface ArtboardScreenHeaderProps {
  screen: ScreenInfo
  screenX: number
  screenY: number
  screenW: number
  isSelected: boolean
  isHovered: boolean
  isCrowded: boolean
  lintResult?: ScreenLintResult
  isLintPending?: boolean
  onHeaderMouseDown: (event: React.MouseEvent, screen: ScreenInfo) => void
  onHoverChange: (screenId: string | null) => void
  onOpenLintPopover?: (screenId: string, clientX: number, clientY: number) => void
}

function summarizeLintTooltip(
  lintResult: ScreenLintResult,
  t: ReturnType<typeof useI18n>['t'],
): string {
  if (lintResult.errors === 0 && lintResult.warnings === 0) {
    return t('lint.statusOkTooltip')
  }
  const firstMsg = lintResult.issues[0]?.message ?? ''
  const shortMsg = firstMsg.length > 42 ? `${firstMsg.slice(0, 42)}…` : firstMsg
  if (lintResult.errors > 0) {
    return lintResult.errors === 1
      ? t('lint.statusErrorsOne', { count: lintResult.errors, first: shortMsg })
      : t('lint.statusErrorsMany', { count: lintResult.errors, first: shortMsg })
  }
  return lintResult.warnings === 1
    ? t('lint.statusWarningsOne', { count: lintResult.warnings, first: shortMsg })
    : t('lint.statusWarningsMany', { count: lintResult.warnings, first: shortMsg })
}

export const ArtboardScreenHeader = memo(function ArtboardScreenHeader({
  screen,
  screenX,
  screenY,
  screenW,
  isSelected,
  isHovered,
  isCrowded,
  lintResult,
  isLintPending = false,
  onHeaderMouseDown,
  onHoverChange,
  onOpenLintPopover,
}: ArtboardScreenHeaderProps) {
  const { t } = useI18n()

  const emphasized = isSelected || isHovered
  const hiddenByCrowding = isCrowded && !emphasized
  const showDims = emphasized || screenW >= 155
  const showName = emphasized || screenW >= 46
  const maxWidth = emphasized ? Math.max(180, screenW) : Math.max(18, screenW)

  const dotClass = lintResult
    ? lintResult.errors > 0
      ? 'is-err'
      : lintResult.warnings > 0
        ? 'is-warn'
        : 'is-ok'
    : 'is-pending'

  const tooltipText = lintResult
    ? summarizeLintTooltip(lintResult, t)
    : isLintPending
      ? t('lint.auditingShort')
      : ''

  if (hiddenByCrowding || (!showName && !lintResult && !isLintPending)) {
    return null
  }

  return (
    <div
      className={`uf-artboard-head-screen ${isSelected ? 'is-selected' : ''} ${
        isHovered ? 'is-hovered' : ''
      }`}
      data-head-screen-id={screen.id}
      style={{
        transform: `translate3d(${Math.round(screenX)}px, ${Math.round(screenY - 24)}px, 0)`,
        maxWidth: `${Math.round(maxWidth)}px`,
      }}
      onMouseDown={(event) => onHeaderMouseDown(event, screen)}
      onMouseEnter={() => onHoverChange(screen.id)}
      onMouseLeave={() => onHoverChange(null)}
      title={`${screen.title} (${screen.width} × ${screen.height})`}
    >
      {lintResult && onOpenLintPopover ? (
        <button
          type="button"
          className="uf-status-dot-wrap"
          aria-label={tooltipText}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            onOpenLintPopover(screen.id, event.clientX, event.clientY)
          }}
        >
          <span className={`uf-status-dot ${dotClass}`} />
          <span className="uf-dot-tooltip" role="tooltip">
            <span className={`uf-status-dot ${dotClass}`} />
            <span>{tooltipText}</span>
          </span>
        </button>
      ) : isLintPending ? (
        <span
          className="uf-status-dot-wrap is-passive"
          aria-label={tooltipText}
          title={tooltipText}
        >
          <span className="uf-status-dot is-pending" />
        </span>
      ) : null}

      {showName && (
        <span className={`uf-artboard-name ${isSelected ? 'is-selected' : ''}`}>
          {screen.title}
        </span>
      )}

      {showDims && (
        <span className="uf-artboard-size">
          {screen.width} × {screen.height}
        </span>
      )}
    </div>
  )
})

export const ArtboardFrame = memo(function ArtboardFrame({
  screen,
  position,
  zoom,
  isSelected,
  isHovered,
  isVisibleInViewport,
  hoveredLayer,
  selectedLayer,
  isInlineEditing,
  onRegisterIframe,
  onSurfaceMouseDown,
  onSurfaceDoubleClick,
  onHoverChange,
}: ArtboardFrameProps) {
  const [loadedKey, setLoadedKey] = useState<string>('')
  const frameSrc = useMemo(
    () => `${screen.url}&v=${screen.updatedAt}`,
    [screen.url, screen.updatedAt],
  )
  const isLoaded = loadedKey === frameSrc

  const iframeRefCallback = useCallback(
    (node: HTMLIFrameElement | null) => {
      onRegisterIframe(screen.id, node)
    },
    [onRegisterIframe, screen.id],
  )

  const inverseScale = 1 / Math.max(zoom, 0.1)

  return (
    <div
      className={`artboard-root ${isSelected ? 'is-selected' : ''} ${isHovered ? 'is-hovered' : ''}`}
      data-screen-id={screen.id}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${screen.width}px`,
        height: `${screen.height}px`,
      }}
      onMouseEnter={() => onHoverChange(screen.id)}
      onMouseLeave={() => onHoverChange(null)}
    >

      <div
        className="artboard-surface"
        style={{
          width: `${screen.width}px`,
          height: `${screen.height}px`,
        }}
      >
        {isVisibleInViewport ? (
          <>
            {!isLoaded && <div className="artboard-skeleton" aria-hidden="true" />}
            <iframe
              ref={iframeRefCallback}
              className={`artboard-iframe ${isLoaded ? 'is-loaded' : ''} ${
                isInlineEditing ? 'is-interactive' : ''
              }`}
              src={frameSrc}
              title={screen.title}
              width={screen.width}
              height={screen.height}
              scrolling="no"
              sandbox="allow-scripts allow-same-origin"
              onLoad={() => setLoadedKey(frameSrc)}
            />
          </>
        ) : (
          <div className="artboard-placeholder" aria-hidden="true">
            <span className="artboard-placeholder-title">{screen.title}</span>
            <span className="artboard-placeholder-dims">
              {screen.width} × {screen.height}
            </span>
          </div>
        )}

        {!isInlineEditing && (
          <div
            className="artboard-hit-layer"
            onMouseDown={(event) => onSurfaceMouseDown(event, screen)}
            onDoubleClick={(event) => onSurfaceDoubleClick(event, screen)}
          />
        )}

        <SelectionOverlay
          screenId={screen.id}
          zoom={zoom}
          hoveredLayer={hoveredLayer}
          selectedLayer={selectedLayer}
        />
      </div>

      <div
        className="artboard-outline"
        style={{
          boxShadow: isSelected
            ? `0 0 0 ${Math.max(1.5, 2 * inverseScale)}px var(--color-selection)`
            : isHovered
              ? `0 0 0 ${Math.max(1, 1.5 * inverseScale)}px var(--color-selection)`
              : undefined,
        }}
        aria-hidden="true"
      />
    </div>
  )
})
