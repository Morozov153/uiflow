import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n'
import type {
  ExportProgressEvent,
  ExportScale,
  ExportZipOptions,
  ScreenInfo,
} from '../../shared/types'
import { CloseIcon, CubePackageIcon } from '../Icons'
import { SlidingSegmentedControl } from '../SlidingSegmentedControl'

interface ExportZipModalProps {
  screens: ScreenInfo[]
  defaultScale: ExportScale
  isExporting: boolean
  exportProgress?: ExportProgressEvent | null
  onCancelExport?: () => void
  onExport: (options: ExportZipOptions) => Promise<void>
  onClose: () => void
}

export function ExportZipModal({
  screens,
  defaultScale,
  isExporting,
  exportProgress,
  onCancelExport,
  onExport,
  onClose,
}: ExportZipModalProps) {
  const { t } = useI18n()
  const [includePng, setIncludePng] = useState(true)
  const [pngScale, setPngScale] = useState<ExportScale>(defaultScale)
  const [includeHtml, setIncludeHtml] = useState(true)
  const [includeSvg, setIncludeSvg] = useState(false)
  const [includeHandoffMd, setIncludeHandoffMd] = useState(true)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isExporting) {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isExporting, onClose])

  const hasAnyFormat = includePng || includeHtml || includeSvg || includeHandoffMd

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!hasAnyFormat || isExporting) return
    await onExport({
      screenIds: screens.map((s) => s.id),
      includePng,
      pngScale,
      includeHtml,
      includeSvg,
      includeHandoffMd,
    })
  }

  return (
    <div
      className="uf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('exportZip.title')}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isExporting) onClose()
      }}
    >
      <form className="uf-modal-card uf-modal-card-compact" onSubmit={(e) => void handleSubmit(e)}>
        <header className="uf-modal-header">
          <div className="uf-modal-title-block">
            <h2 className="uf-modal-title">{t('exportZip.title')}</h2>
            <p className="uf-modal-subtitle">
              {t('exportZip.summary', { count: screens.length })}
            </p>
          </div>
          <button
            type="button"
            className="uf-icon-btn"
            aria-label={t('common.close')}
            title={t('common.close')}
            disabled={isExporting}
            onClick={onClose}
          >
            <CloseIcon size={16} />
          </button>
        </header>

        <div className="uf-modal-body">
          <div className="modal-screens-chips">
            {screens.slice(0, 6).map((s) => (
              <span key={s.id} className="uf-pill" title={s.title}>
                {s.title}
              </span>
            ))}
            {screens.length > 6 && (
              <span className="uf-pill">+{screens.length - 6}</span>
            )}
          </div>

          <div className="uf-settings-list">
            <div className="uf-setting-row">
              <label className="uf-export-check-label">
                <input
                  type="checkbox"
                  checked={includePng}
                  onChange={(e) => setIncludePng(e.target.checked)}
                />
                <div className="uf-setting-copy">
                  <span className="uf-setting-title">{t('exportZip.optPng')}</span>
                  <span className="uf-setting-desc">{t('exportZip.optPngHint')}</span>
                </div>
              </label>
              {includePng && (
                <SlidingSegmentedControl<ExportScale>
                  value={pngScale}
                  onChange={setPngScale}
                  ariaLabel={t('settings.exportScale')}
                  options={[
                    { value: 1, label: '@1x' },
                    { value: 2, label: '@2x' },
                    { value: 3, label: '@3x' },
                  ]}
                />
              )}
            </div>

            <label className="uf-setting-row uf-export-check-row">
              <input
                type="checkbox"
                checked={includeHtml}
                onChange={(e) => setIncludeHtml(e.target.checked)}
              />
              <div className="uf-setting-copy">
                <span className="uf-setting-title">{t('exportZip.optHtml')}</span>
                <span className="uf-setting-desc">{t('exportZip.optHtmlHint')}</span>
              </div>
            </label>

            <label className="uf-setting-row uf-export-check-row">
              <input
                type="checkbox"
                checked={includeSvg}
                onChange={(e) => setIncludeSvg(e.target.checked)}
              />
              <div className="uf-setting-copy">
                <span className="uf-setting-title">{t('exportZip.optSvg')}</span>
                <span className="uf-setting-desc">{t('exportZip.optSvgHint')}</span>
              </div>
            </label>

            <label className="uf-setting-row uf-export-check-row">
              <input
                type="checkbox"
                checked={includeHandoffMd}
                onChange={(e) => setIncludeHandoffMd(e.target.checked)}
              />
              <div className="uf-setting-copy">
                <span className="uf-setting-title">{t('exportZip.optHandoff')}</span>
                <span className="uf-setting-desc">{t('exportZip.optHandoffHint')}</span>
              </div>
            </label>
          </div>
        </div>

        {isExporting && exportProgress && (
          <div className="uf-export-modal-progress" role="status" aria-live="polite">
            <div className="uf-export-progress-head">
              <span className="uf-export-progress-title">
                {exportProgress.phase === 'packaging'
                  ? t('export.progressPackaging')
                  : t('export.progressRendering', {
                      current: Math.min(exportProgress.current, exportProgress.total),
                      total: exportProgress.total,
                    })}
              </span>
              <span className="uf-export-progress-pct">
                {exportProgress.total > 0
                  ? `${Math.min(100, Math.round((exportProgress.current / exportProgress.total) * 100))}%`
                  : '0%'}
              </span>
            </div>
            {exportProgress.screenTitle && exportProgress.phase === 'rendering' && (
              <div className="uf-export-progress-sub">{exportProgress.screenTitle}</div>
            )}
            <div className="uf-export-progress-bar">
              <div
                className="uf-export-progress-fill"
                style={{
                  width: `${
                    exportProgress.phase === 'packaging'
                      ? 100
                      : exportProgress.total > 0
                        ? Math.max(4, Math.min(100, Math.round((exportProgress.current / exportProgress.total) * 100)))
                        : 10
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        <footer className="uf-modal-footer">
          <span className="uf-field-hint" />
          <div className="uf-modal-footer-actions">
            <button
              type="button"
              className="uf-btn-secondary"
              onClick={() => {
                if (isExporting) {
                  onCancelExport?.()
                } else {
                  onClose()
                }
              }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="uf-btn-primary"
              disabled={!hasAnyFormat || isExporting}
            >
              <CubePackageIcon size={14} />
              <span>{isExporting ? t('exportZip.exporting') : t('exportZip.submit')}</span>
            </button>
          </div>
        </footer>
      </form>
    </div>
  )
}
