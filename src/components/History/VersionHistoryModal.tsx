import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import type { ScreenInfo, ScreenVersionEntry } from '../../shared/types'
import { CloseIcon, RestoreArrowIcon, SplitHandleSvg } from '../Icons'
import { SlidingSegmentedControl } from '../SlidingSegmentedControl'

interface VersionHistoryModalProps {
  screen: ScreenInfo
  onRestored: (screenId: string, version: number) => void
  onClose: () => void
}

type CompareMode = 'split' | 'side-by-side'

function formatSnapshotDateTime(
  iso: string,
  locale: 'ru' | 'en',
  t: ReturnType<typeof useI18n>['t'],
): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const now = new Date()
  const timeStr = date.toLocaleTimeString(locale === 'ru' ? 'ru-RU' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const diffDays = Math.round((startOfToday - startOfTarget) / 86_400_000)

  if (diffDays === 0) return `${t('welcome.today')}, ${timeStr}`
  if (diffDays === 1) return `${t('welcome.yesterday')}, ${timeStr}`
  const dayMonth = date
    .toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-US', {
      day: 'numeric',
      month: 'short',
    })
    .replace(/\.$/, '')
  return `${dayMonth}, ${timeStr}`
}

function formatShortTime(iso: string, locale: 'ru' | 'en'): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString(locale === 'ru' ? 'ru-RU' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function VersionRenderSurface({
  entry,
  screen,
  stageWidth,
  stageHeight,
}: {
  entry: ScreenVersionEntry
  screen: ScreenInfo
  stageWidth: number
  stageHeight: number
}) {
  if (entry.thumbUrl) {
    return (
      <img
        src={entry.thumbUrl}
        alt={`v${entry.version}`}
        draggable={false}
      />
    )
  }

  const scale = Math.min(
    1,
    Math.max(0.1, Math.min(stageWidth / screen.width, stageHeight / screen.height)),
  )
  return (
    <div
      className="history-iframe-frame"
      style={{
        width: `${Math.round(screen.width * scale)}px`,
        height: `${Math.round(screen.height * scale)}px`,
      }}
    >
      <iframe
        className="history-preview-iframe"
        src={entry.htmlUrl}
        title={`v${entry.version}`}
        width={screen.width}
        height={screen.height}
        scrolling="no"
        sandbox="allow-scripts allow-same-origin"
        style={{ transform: `scale(${scale})` }}
      />
    </div>
  )
}

export function VersionHistoryModal({
  screen,
  onRestored,
  onClose,
}: VersionHistoryModalProps) {
  const { locale, t } = useI18n()
  const [versions, setVersions] = useState<ScreenVersionEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [restoring, setRestoring] = useState(false)
  const [compareMode, setCompareMode] = useState<CompareMode>('split')
  const [beforeVersion, setBeforeVersion] = useState<number | null>(null)
  const [afterVersion, setAfterVersion] = useState<number | null>(null)
  const [splitPercent, setSplitPercent] = useState(50)
  const splitFrameRef = useRef<HTMLDivElement | null>(null)
  const [boxSize, setBoxSize] = useState({ width: 822, height: 520 })

  const loadVersions = useCallback(async () => {
    const api = window.uiflow
    if (!api) return
    setLoading(true)
    try {
      const list = await api.listScreenVersions(screen.id)
      setVersions(list)
      if (list.length >= 2) {
        setBeforeVersion((prev) =>
          prev !== null && list.some((v) => v.version === prev)
            ? prev
            : list[list.length - 2].version,
        )
        setAfterVersion((prev) =>
          prev !== null && list.some((v) => v.version === prev)
            ? prev
            : list[list.length - 1].version,
        )
      } else if (list.length === 1) {
        setBeforeVersion(list[0].version)
        setAfterVersion(list[0].version)
      }
    } finally {
      setLoading(false)
    }
  }, [screen.id])

  useEffect(() => {
    void loadVersions()
  }, [loadVersions])

  useEffect(() => {
    const el = splitFrameRef.current
    if (!el) return
    const update = () => {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) {
        setBoxSize({ width: r.width, height: r.height })
      }
    }
    update()
    const obs = new ResizeObserver(update)
    obs.observe(el)
    return () => obs.disconnect()
  }, [compareMode, versions.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !restoring) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, restoring])

  const beforeEntry = useMemo(
    () => versions.find((v) => v.version === beforeVersion) ?? versions[0] ?? null,
    [beforeVersion, versions],
  )
  const afterEntry = useMemo(
    () =>
      versions.find((v) => v.version === afterVersion) ??
      versions[versions.length - 1] ??
      null,
    [afterVersion, versions],
  )

  const latestVersion = versions[versions.length - 1]?.version ?? null

  const handleRestore = async (targetVersion: number) => {
    const api = window.uiflow
    if (!api || restoring) return
    setRestoring(true)
    try {
      const next = await api.restoreScreenVersion(screen.id, targetVersion)
      setVersions(next)
      if (next.length > 0) {
        setAfterVersion(next[next.length - 1].version)
      }
      onRestored(screen.id, targetVersion)
    } finally {
      setRestoring(false)
    }
  }

  const startSplitDrag = (event: React.MouseEvent) => {
    event.preventDefault()
    const updateFromClientX = (clientX: number) => {
      const frame = splitFrameRef.current
      if (!frame) return
      const rect = frame.getBoundingClientRect()
      if (rect.width <= 0) return
      const pct = Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100))
      setSplitPercent(pct)
    }
    updateFromClientX(event.clientX)
    const onMove = (e: MouseEvent) => updateFromClientX(e.clientX)
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const reversedVersions = useMemo(() => [...versions].reverse(), [versions])

  return (
    <div
      className="uf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('history.title')}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !restoring) onClose()
      }}
    >
      <div className="uf-history-card">
        <header className="uf-modal-header">
          <div className="uf-modal-title-block">
            <h2 className="uf-modal-title">
              {t('history.title')} — {screen.title}
            </h2>
            <p className="uf-modal-subtitle">{t('history.subtitle')}</p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <SlidingSegmentedControl<CompareMode>
              value={compareMode}
              onChange={setCompareMode}
              ariaLabel={t('history.compareMode')}
              options={[
                { value: 'split', label: t('history.modeSplit') },
                { value: 'side-by-side', label: t('history.modeSideBySide') },
              ]}
            />

            <button
              type="button"
              className="uf-icon-btn"
              aria-label={t('common.close')}
              title={t('common.close')}
              disabled={restoring}
              onClick={onClose}
            >
              <CloseIcon size={16} />
            </button>
          </div>
        </header>

        <div className="uf-history-layout">
          <aside className="uf-history-timeline is-compact">
            <div className="uf-section-head" style={{ padding: '2px 4px 4px' }}>
              <span>{t('history.timelineLabel')}</span>
              <span className="uf-section-count">{versions.length}</span>
            </div>

            {loading ? (
              <div className="history-empty">{t('inspector.loading')}</div>
            ) : reversedVersions.length === 0 ? (
              <div className="history-empty">{t('history.empty')}</div>
            ) : (
              <div className="uf-min-step-list">
                {reversedVersions.map((entry) => {
                  const isBefore = beforeEntry?.version === entry.version
                  const isAfter = afterEntry?.version === entry.version
                  const isCurrent = latestVersion === entry.version

                  return (
                    <div
                      key={entry.version}
                      className={`uf-min-step ${isAfter ? 'is-after' : isBefore ? 'is-before' : ''}`}
                    >
                      <div className="uf-min-step-info">
                        <span className="uf-min-step-ver">
                          <span>v{entry.version}</span>
                          {isCurrent && (
                            <>
                              <span className="uf-bullet" aria-hidden="true" />
                              <span>{t('history.current')}</span>
                            </>
                          )}
                        </span>
                        <span className="uf-min-step-time">
                          {formatSnapshotDateTime(entry.createdAt, locale, t)}
                        </span>
                      </div>

                      <div className="uf-step-picker-btns">
                        <button
                          type="button"
                          className={`uf-pick-btn ${isBefore ? 'is-before-active' : ''}`}
                          onClick={() => setBeforeVersion(entry.version)}
                        >
                          {t('history.setBefore')}
                        </button>
                        <button
                          type="button"
                          className={`uf-pick-btn ${isAfter ? 'is-after-active' : ''}`}
                          onClick={() => setAfterVersion(entry.version)}
                        >
                          {t('history.setAfter')}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </aside>

          <section className="uf-compare-stage">
            {!beforeEntry || !afterEntry ? (
              <div className="history-empty">{t('history.empty')}</div>
            ) : compareMode === 'split' ? (
              <>
                <div className="uf-compare-labels">
                  <span className="uf-pill is-warning">
                    <span>{t('history.beforeLabel')}</span>
                    <span className="uf-bullet is-current" aria-hidden="true" />
                    <span>
                      v{beforeEntry.version} ({formatShortTime(beforeEntry.createdAt, locale)})
                    </span>
                  </span>
                  <span className="uf-pill is-selection">
                    <span>{t('history.afterLabel')}</span>
                    <span className="uf-bullet is-current" aria-hidden="true" />
                    <span>
                      v{afterEntry.version} ({formatShortTime(afterEntry.createdAt, locale)})
                    </span>
                  </span>
                </div>

                <div
                  ref={splitFrameRef}
                  className="uf-compare-frame"
                  onMouseDown={startSplitDrag}
                >
                  <div className="uf-compare-layer">
                    <VersionRenderSurface
                      entry={afterEntry}
                      screen={screen}
                      stageWidth={boxSize.width}
                      stageHeight={boxSize.height}
                    />
                  </div>
                  <div
                    className="uf-compare-layer"
                    style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                  >
                    <VersionRenderSurface
                      entry={beforeEntry}
                      screen={screen}
                      stageWidth={boxSize.width}
                      stageHeight={boxSize.height}
                    />
                  </div>

                  <div
                    className="uf-split-rail"
                    style={{ left: `${splitPercent}%` }}
                    role="slider"
                    aria-label={t('history.modeSplit')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(splitPercent)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft') setSplitPercent((p) => Math.max(2, p - 4))
                      if (e.key === 'ArrowRight') setSplitPercent((p) => Math.min(98, p + 4))
                    }}
                  >
                    <SplitHandleSvg />
                  </div>
                </div>
              </>
            ) : (
              <div ref={splitFrameRef} className="uf-side-by-side-grid">
                <div className="uf-side-col">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="uf-pill is-warning">
                      <span>{t('history.beforeLabel')}</span>
                      <span className="uf-bullet is-current" aria-hidden="true" />
                      <span>
                        v{beforeEntry.version} ({formatShortTime(beforeEntry.createdAt, locale)})
                      </span>
                    </span>
                    <span className="uf-artboard-size">
                      {screen.width} × {screen.height}
                    </span>
                  </div>
                  <div className="uf-side-frame is-old">
                    <VersionRenderSurface
                      entry={beforeEntry}
                      screen={screen}
                      stageWidth={Math.max(240, boxSize.width / 2 - 20)}
                      stageHeight={Math.max(240, boxSize.height - 36)}
                    />
                  </div>
                </div>

                <div className="uf-side-col">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="uf-pill is-selection">
                      <span>{t('history.afterLabel')}</span>
                      <span className="uf-bullet is-current" aria-hidden="true" />
                      <span>
                        v{afterEntry.version} ({formatShortTime(afterEntry.createdAt, locale)})
                      </span>
                    </span>
                    <span className="uf-artboard-size">
                      {screen.width} × {screen.height}
                    </span>
                  </div>
                  <div className="uf-side-frame is-new">
                    <VersionRenderSurface
                      entry={afterEntry}
                      screen={screen}
                      stageWidth={Math.max(240, boxSize.width / 2 - 20)}
                      stageHeight={Math.max(240, boxSize.height - 36)}
                    />
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        <footer className="uf-modal-footer">
          <span className="uf-field-hint">
            {beforeEntry && afterEntry
              ? t('history.comparingSummary', {
                  before: beforeEntry.version,
                  after: afterEntry.version,
                })
              : ''}
          </span>
          <div className="uf-modal-footer-actions">
            <button
              type="button"
              className="uf-btn-secondary"
              disabled={restoring}
              onClick={onClose}
            >
              {t('common.close')}
            </button>
            {beforeEntry && beforeEntry.version !== latestVersion && (
              <button
                type="button"
                className="uf-btn-primary"
                disabled={restoring}
                onClick={() => void handleRestore(beforeEntry.version)}
              >
                <RestoreArrowIcon size={14} />
                <span>{t('history.restoreVersion', { version: beforeEntry.version })}</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  )
}
