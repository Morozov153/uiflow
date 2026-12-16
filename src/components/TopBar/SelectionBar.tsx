import { memo } from 'react'
import { useI18n } from '../../i18n'
import type { ScreenInfo, SelectedLayerRef } from '../../shared/types'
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
  onExportFormat?: (format: 'png' | 'jpg' | 'svg') => void
  onOpenZipModal?: () => void
  onOpenPreview?: (screenId: string) => void
  onOpenHistory?: (screenId: string) => void
  onTidySelection: () => void
}

export const SelectionBar = memo(function SelectionBar({
  selectedScreens,
  selectedLayer,
  isExporting = false,
  onExportReadyMockup,
  onExportFormat,
  onOpenZipModal,
  onOpenPreview,
  onOpenHistory,
  onTidySelection,
}: SelectionBarProps) {
  const { t } = useI18n()

  if (!selectedLayer && selectedScreens.length === 0) return null

  const singleScreen = selectedScreens.length === 1 ? selectedScreens[0] : null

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

  const canSingleExport = Boolean(selectedLayer || singleScreen)
  const previewTargetId = selectedLayer?.screenId ?? singleScreen?.id ?? null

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
          onClick={onExportReadyMockup}
        >
          <CubePackageIcon size={13} />
          <span>{t('selectionBar.readyMockup')}</span>
        </button>

        {canSingleExport && (
          <>
            <button
              type="button"
              className="uf-sel-btn"
              disabled={!onExportFormat || isExporting}
              title={t('selectionBar.exportPng')}
              onClick={() => onExportFormat?.('png')}
            >
              PNG
            </button>
            <button
              type="button"
              className="uf-sel-btn"
              disabled={!onExportFormat || isExporting}
              title={t('selectionBar.exportSvg')}
              onClick={() => onExportFormat?.('svg')}
            >
              SVG
            </button>
          </>
        )}

        {selectedScreens.length > 0 && (
          <button
            type="button"
            className="uf-sel-btn"
            disabled={!onOpenZipModal || isExporting}
            title={t('selectionBar.exportZip')}
            onClick={onOpenZipModal}
          >
            {t('selectionBar.zip')}
          </button>
        )}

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
