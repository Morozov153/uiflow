import { memo, useEffect, useRef, useState } from 'react'
import { ChevronDown, Download } from 'lucide-react'
import { useI18n } from '../../i18n'
import type { ScreenInfo, SelectedLayerRef, SingleExportFormat } from '../../shared/types'
import {
  CubePackageIcon,
  Grid2x2Icon,
  HistoryClockIcon,
  MonitorIcon,
  PlayIcon,
  SmartphoneIcon,
} from '../Icons'
import { LayerKindIcon } from '../Sidebar/LayersTree'

interface SelectionBarProps {
  selectedScreens: ScreenInfo[]
  selectedLayer: SelectedLayerRef | null
  isExporting?: boolean
  onExportReadyMockup?: () => void
  onExportFormat?: (format: SingleExportFormat) => void
  onOpenZipModal?: () => void
  onOpenPreview?: (screenId: string) => void
  onOpenHistory?: (screenId: string) => void
  onTidySelection: () => void
}

const FORMAT_OPTIONS: Array<{ format: SingleExportFormat; label: string }> = [
  { format: 'png', label: 'PNG' },
  { format: 'jpg', label: 'JPEG' },
  { format: 'pdf', label: 'PDF' },
  { format: 'svg', label: 'SVG' },
  { format: 'html', label: 'HTML' },
]

export const SelectionBar = memo(function SelectionBar({
  selectedScreens,
  selectedLayer,
  isExporting = false,
  onExportReadyMockup,
  onExportFormat,
  onOpenPreview,
  onOpenHistory,
  onTidySelection,
}: SelectionBarProps) {
  const { t } = useI18n()
  const [formatMenuOpen, setFormatMenuOpen] = useState(false)
  const formatMenuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!formatMenuOpen) return
    const handlePointerDown = (event: MouseEvent) => {
      if (formatMenuRef.current && !formatMenuRef.current.contains(event.target as Node)) {
        setFormatMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFormatMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', handlePointerDown, true)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown, true)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [formatMenuOpen])

  useEffect(() => {
    if (isExporting) setFormatMenuOpen(false)
  }, [isExporting])

  if (!selectedLayer && selectedScreens.length === 0) return null

  const singleScreen = selectedScreens.length === 1 ? selectedScreens[0] : null
  const isMultiSelect = !selectedLayer && selectedScreens.length > 1

  const title = selectedLayer
    ? selectedLayer.label
    : singleScreen
      ? singleScreen.title
      : t('canvas.selectedCount', { count: selectedScreens.length })

  const dims = selectedLayer
    ? `${selectedLayer.rect.width} × ${selectedLayer.rect.height}`
    : singleScreen
      ? `${singleScreen.width} × ${singleScreen.height}`
      : null

  const previewTargetId = selectedLayer?.screenId ?? singleScreen?.id ?? null

  const getFormatDesc = (format: SingleExportFormat): string => {
    switch (format) {
      case 'png':
        return t('selectionBar.formatPngDesc')
      case 'jpg':
        return t('selectionBar.formatJpgDesc')
      case 'pdf':
        return isMultiSelect
          ? t('selectionBar.formatPdfDescMulti')
          : t('selectionBar.formatPdfDescSingle')
      case 'svg':
        return t('selectionBar.formatSvgDesc')
      case 'html':
        return t('selectionBar.formatHtmlDesc')
    }
  }

  return (
    <div
      className="uf-selection-bar"
      role="toolbar"
      aria-label={t('selectionBar.ariaLabel')}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div className="uf-sel-item-group">
        <span className="uf-sel-item-icon" aria-hidden="true">
          {selectedLayer ? (
            <LayerKindIcon
              tag={selectedLayer.tag}
              label={selectedLayer.label}
              fromInclude={selectedLayer.fromInclude}
            />
          ) : singleScreen?.device === 'mobile' || singleScreen?.device === 'tablet' ? (
            <SmartphoneIcon size={14} />
          ) : (
            <MonitorIcon size={14} />
          )}
        </span>
        <span className="uf-sel-name" title={title}>
          {title}
        </span>
        {dims && <span className="uf-sel-dims">{dims}</span>}
      </div>

      <span className="uf-sel-divider uf-sel-item-divider" aria-hidden="true" />

      <div className="uf-sel-actions">
        <button
          type="button"
          className="uf-sel-btn is-primary"
          disabled={!onExportReadyMockup || isExporting}
          title={t('selectionBar.readyMockupHint')}
          onClick={() => {
            setFormatMenuOpen(false)
            onExportReadyMockup?.()
          }}
        >
          <CubePackageIcon size={13} />
          <span>{t('selectionBar.readyMockup')}</span>
        </button>

        <div className="uf-sel-format-wrap" ref={formatMenuRef}>
          <button
            type="button"
            className={`uf-sel-btn uf-sel-format-trigger ${formatMenuOpen ? 'is-open' : ''}`}
            disabled={!onExportFormat || isExporting}
            title={t('selectionBar.formatMenuHint')}
            aria-haspopup="menu"
            aria-expanded={formatMenuOpen}
            onClick={() => setFormatMenuOpen((prev) => !prev)}
          >
            <Download size={12} strokeWidth={1.85} />
            <span>{t('selectionBar.formatMenu')}</span>
            <ChevronDown
              size={12}
              strokeWidth={1.85}
              className={`uf-sel-format-chevron ${formatMenuOpen ? 'is-open' : ''}`}
            />
          </button>

          {formatMenuOpen && (
            <div className="uf-sel-format-menu" role="menu">
              {FORMAT_OPTIONS.map((item) => (
                <button
                  key={item.format}
                  type="button"
                  className="uf-sel-format-item"
                  role="menuitem"
                  onClick={() => {
                    setFormatMenuOpen(false)
                    onExportFormat?.(item.format)
                  }}
                >
                  <span className="uf-sel-format-ext">{item.label}</span>
                  <span className="uf-sel-format-desc">{getFormatDesc(item.format)}</span>
                </button>
              ))}
              {isMultiSelect && (
                <div className="uf-sel-format-hint">
                  {t('selectionBar.formatFolderHint', { count: selectedScreens.length })}
                </div>
              )}
            </div>
          )}
        </div>

        {previewTargetId && (
          <>
            <span className="uf-sel-divider" aria-hidden="true" />
            <button
              type="button"
              className="uf-sel-btn"
              disabled={!onOpenPreview}
              title={t('selectionBar.preview')}
              onClick={() => onOpenPreview?.(previewTargetId)}
            >
              <PlayIcon size={13} />
              <span className="uf-sel-label-collapsible">{t('selectionBar.preview')}</span>
            </button>
          </>
        )}

        {previewTargetId && onOpenHistory && (
          <button
            type="button"
            className="uf-sel-btn"
            title={t('selectionBar.history')}
            onClick={() => onOpenHistory(previewTargetId)}
          >
            <HistoryClockIcon size={13} />
            <span className="uf-sel-label-collapsible">{t('selectionBar.history')}</span>
          </button>
        )}

        {selectedScreens.length > 1 && !selectedLayer && (
          <button
            type="button"
            className="uf-sel-btn"
            title={t('canvas.menu.tidySelection')}
            onClick={onTidySelection}
          >
            <Grid2x2Icon size={13} />
            <span className="uf-sel-label-collapsible">{t('selectionBar.align')}</span>
          </button>
        )}
      </div>
    </div>
  )
})
