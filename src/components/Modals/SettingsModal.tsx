import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n'
import type {
  AppSettings,
  ExportScale,
  HistoryLimit,
  Locale,
  SelectionStyle,
  ThemeMode,
} from '../../shared/types'
import { CloseIcon } from '../Icons'
import { SlidingSegmentedControl } from '../SlidingSegmentedControl'

interface SettingsModalProps {
  settings: AppSettings
  onUpdateSettings: (patch: Partial<AppSettings>) => void
  onClose: () => void
}

export function SettingsModal({
  settings,
  onUpdateSettings,
  onClose,
}: SettingsModalProps) {
  const { t } = useI18n()
  const [activeTooltip, setActiveTooltip] = useState<SelectionStyle | null>(null)

  const setLocale = (locale: Locale) => onUpdateSettings({ locale })
  const setTheme = (theme: ThemeMode) => onUpdateSettings({ theme })
  const setSelectionStyle = (selectionStyle: SelectionStyle) =>
    onUpdateSettings({ selectionStyle })
  const setScale = (defaultExportScale: ExportScale) =>
    onUpdateSettings({ defaultExportScale })
  const setHistoryLimit = (historyLimitPerScreen: HistoryLimit) =>
    onUpdateSettings({ historyLimitPerScreen })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      className="uf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('settings.title')}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="uf-modal-card">
        <header className="uf-modal-header">
          <div className="uf-modal-title-block">
            <h2 className="uf-modal-title">{t('settings.titleShort')}</h2>
            <p className="uf-modal-subtitle">{t('settings.subtitle')}</p>
          </div>
          <button
            type="button"
            className="uf-icon-btn"
            aria-label={t('common.close')}
            title={t('common.close')}
            onClick={onClose}
          >
            <CloseIcon size={16} />
          </button>
        </header>

        <div
          className="uf-modal-body"
          onScroll={() => {
            if (activeTooltip) setActiveTooltip(null)
          }}
        >
          <div className="uf-settings-list">
            <div className="uf-setting-row">
              <div className="uf-setting-copy">
                <span className="uf-setting-title">{t('locale.label')}</span>
                <span className="uf-setting-desc">{t('settings.localeHint')}</span>
              </div>
              <SlidingSegmentedControl<Locale>
                value={settings.locale}
                onChange={setLocale}
                ariaLabel={t('locale.label')}
                options={[
                  { value: 'ru', label: 'Русский' },
                  { value: 'en', label: 'English' },
                ]}
              />
            </div>

            <div className="uf-setting-row">
              <div className="uf-setting-copy">
                <span className="uf-setting-title">{t('theme.label')}</span>
                <span className="uf-setting-desc">{t('settings.themeHint')}</span>
              </div>
              <SlidingSegmentedControl<ThemeMode>
                value={settings.theme}
                onChange={setTheme}
                ariaLabel={t('theme.label')}
                options={[
                  { value: 'dark', label: t('theme.dark') },
                  { value: 'light', label: t('theme.light') },
                ]}
              />
            </div>

            <div className="uf-setting-row">
              <div className="uf-setting-copy">
                <span className="uf-setting-title">{t('settings.selectionStyle')}</span>
                <span className="uf-setting-desc">{t('settings.selectionStyleHint')}</span>
              </div>
              <SlidingSegmentedControl<SelectionStyle>
                value={settings.selectionStyle}
                onChange={(nextStyle) => {
                  setSelectionStyle(nextStyle)
                  setActiveTooltip(null)
                }}
                ariaLabel={t('settings.selectionStyle')}
                onOptionMouseEnter={(opt) => setActiveTooltip(opt)}
                onOptionMouseLeave={(opt) =>
                  setActiveTooltip((prev) => (prev === opt ? null : prev))
                }
                onOptionFocus={(opt, event) => {
                  if (event.currentTarget.matches(':focus-visible')) {
                    setActiveTooltip(opt)
                  }
                }}
                onOptionBlur={(opt) =>
                  setActiveTooltip((prev) => (prev === opt ? null : prev))
                }
                options={[
                  { value: 'windows', label: 'Windows' },
                  { value: 'figma', label: 'Figma' },
                ]}
                renderOptionOverlay={(opt) =>
                  opt === 'windows' ? (
                    <div
                      className={`uf-tooltip-box ${activeTooltip === 'windows' ? 'is-open' : ''}`}
                      role="tooltip"
                    >
                      <span className="uf-tooltip-title">{t('settings.tooltipWindowsTitle')}</span>
                      <div className="uf-tooltip-row">
                        <span>{t('settings.tooltipMultiLabel')}</span>
                        <span className="uf-tooltip-kbd">{t('settings.tooltipWindowsMultiKey')}</span>
                      </div>
                      <div className="uf-tooltip-row">
                        <span>{t('settings.tooltipDeepLabel')}</span>
                        <span className="uf-tooltip-kbd">{t('settings.tooltipWindowsDeepKey')}</span>
                      </div>
                      <div className="uf-tooltip-note">{t('settings.tooltipWindowsNote')}</div>
                    </div>
                  ) : (
                    <div
                      className={`uf-tooltip-box ${activeTooltip === 'figma' ? 'is-open' : ''}`}
                      role="tooltip"
                    >
                      <span className="uf-tooltip-title">{t('settings.tooltipFigmaTitle')}</span>
                      <div className="uf-tooltip-row">
                        <span>{t('settings.tooltipMultiLabel')}</span>
                        <span className="uf-tooltip-kbd">{t('settings.tooltipFigmaMultiKey')}</span>
                      </div>
                      <div className="uf-tooltip-row">
                        <span>{t('settings.tooltipDeepLabel')}</span>
                        <span className="uf-tooltip-kbd">{t('settings.tooltipFigmaDeepKey')}</span>
                      </div>
                      <div className="uf-tooltip-note">{t('settings.tooltipFigmaNote')}</div>
                    </div>
                  )
                }
              />
            </div>

            <div className="uf-setting-row">
              <div className="uf-setting-copy">
                <span className="uf-setting-title">{t('settings.exportScale')}</span>
                <span className="uf-setting-desc">{t('settings.exportScaleHint')}</span>
              </div>
              <SlidingSegmentedControl<ExportScale>
                value={settings.defaultExportScale}
                onChange={setScale}
                ariaLabel={t('settings.exportScale')}
                options={[
                  { value: 1, label: '1x' },
                  { value: 2, label: '2x' },
                  { value: 3, label: '3x' },
                ]}
              />
            </div>

            <div className="uf-setting-row">
              <div className="uf-setting-copy">
                <span className="uf-setting-title">{t('settings.historyLimit')}</span>
                <span className="uf-setting-desc">{t('settings.historyLimitHint')}</span>
              </div>
              <SlidingSegmentedControl<HistoryLimit>
                value={settings.historyLimitPerScreen}
                onChange={setHistoryLimit}
                ariaLabel={t('settings.historyLimit')}
                options={[
                  { value: 10, label: '10' },
                  { value: 20, label: '20' },
                  { value: 50, label: '50' },
                ]}
              />
            </div>

            <div className="uf-setting-row">
              <div className="uf-setting-copy">
                <span className="uf-setting-title">{t('settings.designLinter')}</span>
                <span className="uf-setting-desc">{t('settings.designLinterHint')}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.enableDesignLinter}
                aria-label={t('settings.designLinter')}
                className={`uf-switch ${settings.enableDesignLinter ? 'is-on' : ''}`}
                onClick={() =>
                  onUpdateSettings({ enableDesignLinter: !settings.enableDesignLinter })
                }
              >
                <span className="uf-switch-thumb" />
              </button>
            </div>

            <div className="uf-setting-row">
              <div className="uf-setting-copy">
                <span className="uf-setting-title">{t('settings.autoPreviews')}</span>
                <span className="uf-setting-desc">{t('settings.autoPreviewsHint')}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.enableAutoPreviews}
                aria-label={t('settings.autoPreviews')}
                className={`uf-switch ${settings.enableAutoPreviews ? 'is-on' : ''}`}
                onClick={() =>
                  onUpdateSettings({ enableAutoPreviews: !settings.enableAutoPreviews })
                }
              >
                <span className="uf-switch-thumb" />
              </button>
            </div>
          </div>
        </div>

        <footer className="uf-modal-footer">
          <span className="uf-field-hint">{t('settings.autosaveHint')}</span>
          <div className="uf-modal-footer-actions">
            <button type="button" className="uf-btn-primary" onClick={onClose}>
              {t('common.done')}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
