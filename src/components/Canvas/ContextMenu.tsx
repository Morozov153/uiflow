import { useEffect, useRef } from 'react'
import { useI18n } from '../../i18n'
import type { SingleExportFormat } from '../../shared/types'
import {
  CopyIcon,
  CubePackageIcon,
  FitScreenIcon,
  Grid2x2Icon,
  HistoryClockIcon,
  ImageRefIcon,
  PlayIcon,
  RestoreArrowIcon,
  TrashIcon,
} from '../Icons'

export interface ContextMenuState {
  x: number
  y: number
  targetScreenId: string | null
}

interface ContextMenuProps {
  menu: ContextMenuState
  selectedCount: number
  onClose: () => void
  onCopyPng?: () => void
  onExportFormat?: (format: SingleExportFormat) => void
  onOpenZipModal?: () => void
  onOpenPreview?: (screenId: string) => void
  onOpenHistory?: (screenId: string) => void
  onDuplicate: (screenId: string) => void
  onTidyUp: (onlySelected: boolean) => void
  onFitView: (onlySelected: boolean) => void
  onResetZoom: () => void
  onDeleteSelected: () => void
}

export function ContextMenu({
  menu,
  selectedCount,
  onClose,
  onCopyPng,
  onExportFormat,
  onOpenZipModal,
  onOpenPreview,
  onOpenHistory,
  onDuplicate,
  onTidyUp,
  onFitView,
  onResetZoom,
  onDeleteSelected,
}: ContextMenuProps) {
  const { t } = useI18n()
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        onClose()
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    const handleWheel = () => onClose()

    window.addEventListener('mousedown', handlePointerDown, true)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('wheel', handleWheel, { passive: true })
    return () => {
      window.removeEventListener('mousedown', handlePointerDown, true)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('wheel', handleWheel)
    }
  }, [onClose])

  const menuWidth = 248
  const menuHeight = menu.targetScreenId ? 320 : 140
  const left = Math.min(menu.x, Math.max(8, window.innerWidth - menuWidth - 8))
  const top = Math.min(menu.y, Math.max(8, window.innerHeight - menuHeight - 8))

  const hasTarget = Boolean(menu.targetScreenId)

  return (
    <div
      ref={ref}
      className="canvas-context-menu"
      role="menu"
      style={{ left: `${left}px`, top: `${top}px` }}
      onMouseDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      {hasTarget ? (
        <>
          {selectedCount <= 1 && onCopyPng && (
            <button
              type="button"
              className="context-menu-item"
              role="menuitem"
              onClick={() => {
                onCopyPng()
                onClose()
              }}
            >
              <CopyIcon size={14} />
              <span>{t('selectionBar.copyPng')}</span>
            </button>
          )}

          {selectedCount <= 1 && onExportFormat && (
            <button
              type="button"
              className="context-menu-item"
              role="menuitem"
              onClick={() => {
                onExportFormat('png')
                onClose()
              }}
            >
              <ImageRefIcon size={14} />
              <span>{t('selectionBar.exportPng')}</span>
            </button>
          )}

          {onOpenZipModal && (
            <button
              type="button"
              className="context-menu-item"
              role="menuitem"
              onClick={() => {
                onOpenZipModal()
                onClose()
              }}
            >
              <CubePackageIcon size={14} />
              <span>{t('selectionBar.exportZip')}</span>
            </button>
          )}

          <div className="context-menu-sep" role="separator" />

          {menu.targetScreenId && onOpenPreview && (
            <button
              type="button"
              className="context-menu-item"
              role="menuitem"
              onClick={() => {
                onOpenPreview(menu.targetScreenId!)
                onClose()
              }}
            >
              <PlayIcon size={14} />
              <span>{t('canvas.menu.preview')}</span>
            </button>
          )}

          {menu.targetScreenId && onOpenHistory && selectedCount <= 1 && (
            <button
              type="button"
              className="context-menu-item"
              role="menuitem"
              onClick={() => {
                onOpenHistory(menu.targetScreenId!)
                onClose()
              }}
            >
              <HistoryClockIcon size={14} />
              <span>{t('canvas.menu.history')}</span>
            </button>
          )}

          {selectedCount <= 1 && menu.targetScreenId && (
            <button
              type="button"
              className="context-menu-item"
              role="menuitem"
              onClick={() => {
                onDuplicate(menu.targetScreenId!)
                onClose()
              }}
            >
              <CopyIcon size={14} />
              <span>{t('canvas.menu.duplicate')}</span>
            </button>
          )}

          <button
            type="button"
            className="context-menu-item"
            role="menuitem"
            onClick={() => {
              onFitView(true)
              onClose()
            }}
          >
            <FitScreenIcon size={14} />
            <span>{t('canvas.menu.fitSelection')}</span>
          </button>

          <button
            type="button"
            className="context-menu-item"
            role="menuitem"
            onClick={() => {
              onTidyUp(selectedCount > 1)
              onClose()
            }}
          >
            <Grid2x2Icon size={14} />
            <span>
              {selectedCount > 1
                ? t('canvas.menu.tidySelection')
                : t('canvas.menu.tidyAll')}
            </span>
          </button>

          <div className="context-menu-sep" role="separator" />

          <button
            type="button"
            className="context-menu-item is-danger"
            role="menuitem"
            onClick={() => {
              onDeleteSelected()
              onClose()
            }}
          >
            <TrashIcon size={14} />
            <span>
              {selectedCount > 1
                ? t('canvas.menu.deleteMany', { count: selectedCount })
                : t('canvas.menu.deleteOne')}
            </span>
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="context-menu-item"
            role="menuitem"
            onClick={() => {
              onFitView(false)
              onClose()
            }}
          >
            <FitScreenIcon size={14} />
            <span>{t('canvas.menu.fitAll')}</span>
            <kbd className="context-menu-kbd">0</kbd>
          </button>

          <button
            type="button"
            className="context-menu-item"
            role="menuitem"
            onClick={() => {
              onTidyUp(false)
              onClose()
            }}
          >
            <Grid2x2Icon size={14} />
            <span>{t('canvas.menu.tidyAll')}</span>
          </button>

          <button
            type="button"
            className="context-menu-item"
            role="menuitem"
            onClick={() => {
              onResetZoom()
              onClose()
            }}
          >
            <RestoreArrowIcon size={14} />
            <span>{t('canvas.menu.zoom100')}</span>
            <kbd className="context-menu-kbd">1</kbd>
          </button>
        </>
      )}
    </div>
  )
}
