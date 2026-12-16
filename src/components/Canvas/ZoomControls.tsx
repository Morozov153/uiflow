import { memo, useEffect, useRef, useState, type RefObject } from 'react'
import { useI18n } from '../../i18n'
import type { SelectionStyle } from '../../shared/types'
import {
  FitScreenIcon,
  Grid2x2Icon,
  HelpCircleIcon,
  MinusIcon,
  PlusIcon,
} from '../Icons'

interface ZoomControlsProps {
  zoom: number
  zoomValueRef?: RefObject<HTMLButtonElement | null>
  selectionStyle: SelectionStyle
  hasSelection: boolean
  onZoomIn: () => void
  onZoomOut: () => void
  onSetZoom: (nextZoom: number) => void
  onFitView: () => void
  onTidyUp: () => void
}

export const ZoomControls = memo(function ZoomControls({
  zoom,
  zoomValueRef,
  selectionStyle,
  hasSelection,
  onZoomIn,
  onZoomOut,
  onSetZoom,
  onFitView,
  onTidyUp,
}: ZoomControlsProps) {
  const { t } = useI18n()
  const [showHelp, setShowHelp] = useState(false)
  const [isEditingZoom, setIsEditingZoom] = useState(false)
  const [zoomDraft, setZoomDraft] = useState('')
  const zoomInputRef = useRef<HTMLInputElement | null>(null)
  const percent = Math.round(zoom * 100)

  useEffect(() => {
    if (isEditingZoom && zoomInputRef.current) {
      zoomInputRef.current.focus()
      zoomInputRef.current.select()
    }
  }, [isEditingZoom])

  const startZoomEdit = () => {
    setZoomDraft(String(percent))
    setIsEditingZoom(true)
  }

  const commitZoomEdit = () => {
    setIsEditingZoom(false)
    const cleaned = zoomDraft.replace(/[^0-9.,]/g, '').replace(',', '.')
    const parsed = Number.parseFloat(cleaned)
    if (!Number.isFinite(parsed) || parsed <= 0) return
    const clampedPct = Math.min(400, Math.max(10, Math.round(parsed)))
    onSetZoom(clampedPct / 100)
  }

  const cancelZoomEdit = () => {
    setIsEditingZoom(false)
  }

  return (
    <div className="zoom-controls-wrap">
      {showHelp && (
        <div className="canvas-help-popover" role="dialog" aria-label={t('canvas.help.title')}>
          <div className="canvas-help-title">{t('canvas.help.title')}</div>
          <ul className="canvas-help-list">
            <li>
              <span className="help-desc">{t('canvas.help.panDesc')}</span>
              <span className="help-key">{t('canvas.help.panKey')}</span>
            </li>
            <li>
              <span className="help-desc">{t('canvas.help.marqueeDesc')}</span>
              <span className="help-key">{t('canvas.help.marqueeKey')}</span>
            </li>
            <li>
              <span className="help-desc">{t('canvas.help.multiDesc')}</span>
              <span className="help-key">
                {selectionStyle === 'windows' ? 'Ctrl + Click' : 'Ctrl / Shift + Click'}
              </span>
            </li>
            <li>
              <span className="help-desc">{t('canvas.help.zoomDesc')}</span>
              <span className="help-key">{t('canvas.help.zoomKey')}</span>
            </li>
            <li>
              <span className="help-desc">{t('canvas.help.hotkeysDesc')}</span>
              <span className="help-key">0 / 1 / +/-</span>
            </li>
          </ul>
        </div>
      )}

      <div className="uf-zoom-pill" data-layer="Zoom Controls">
        <button
          type="button"
          className="uf-icon-btn is-sm"
          aria-label={t('canvas.zoomOut')}
          title={`${t('canvas.zoomOut')} (-)`}
          onClick={onZoomOut}
        >
          <MinusIcon size={13} />
        </button>

        {isEditingZoom ? (
          <input
            ref={zoomInputRef}
            type="text"
            inputMode="numeric"
            className="uf-zoom-input"
            aria-label={t('canvas.zoomInputHint')}
            value={zoomDraft}
            onChange={(event) => setZoomDraft(event.target.value)}
            onBlur={commitZoomEdit}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                commitZoomEdit()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                cancelZoomEdit()
              }
            }}
          />
        ) : (
          <button
            ref={zoomValueRef}
            type="button"
            className="uf-zoom-val"
            title={t('canvas.zoomInputHint')}
            onClick={startZoomEdit}
          >
            {percent}%
          </button>
        )}

        <button
          type="button"
          className="uf-icon-btn is-sm"
          aria-label={t('canvas.zoomIn')}
          title={`${t('canvas.zoomIn')} (+)`}
          onClick={onZoomIn}
        >
          <PlusIcon size={13} strokeWidth={1.6} />
        </button>

        <span className="uf-topbar-sep" aria-hidden="true" />

        <button
          type="button"
          className="uf-icon-btn is-sm"
          aria-label={t('canvas.menu.fitAll')}
          title={`${t('canvas.menu.fitAll')} (0)`}
          onClick={onFitView}
        >
          <FitScreenIcon size={13} />
        </button>

        <button
          type="button"
          className="uf-icon-btn is-sm"
          aria-label={hasSelection ? t('canvas.menu.tidySelection') : t('canvas.menu.tidyAll')}
          title={hasSelection ? t('canvas.menu.tidySelection') : t('canvas.menu.tidyAll')}
          onClick={onTidyUp}
        >
          <Grid2x2Icon size={13} />
        </button>

        <button
          type="button"
          className="uf-icon-btn is-sm"
          aria-label={t('canvas.help.title')}
          aria-expanded={showHelp}
          title={t('canvas.help.title')}
          onClick={() => setShowHelp((prev) => !prev)}
        >
          <HelpCircleIcon size={13} />
        </button>
      </div>
    </div>
  )
})
