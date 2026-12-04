import { useMemo, useState } from 'react'
import { useI18n } from '../i18n'
import type { RecentProject } from '../shared/types'
import {
  AppLogoIcon,
  ClockIcon,
  CloseIcon,
  FolderOpenIcon,
  PencilEditIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
} from './Icons'

interface WelcomeScreenProps {
  recentProjects: RecentProject[]
  isOpening: boolean
  errorMessage: string | null
  onCreateProject: () => void
  onPickFolder: () => void
  onOpenRecent: (projectPath: string) => void
  onTogglePinRecent: (projectPath: string) => void
  onEditRecent: (projectPath: string) => void
  onRemoveRecent: (projectPath: string) => void
}

function formatScreenCount(
  count: number,
  t: ReturnType<typeof useI18n>['t'],
): string {
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod100 >= 11 && mod100 <= 14) {
    return t('welcome.screensMany', { count })
  }
  if (mod10 === 1) {
    return t('welcome.screensOne', { count })
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return t('welcome.screensFew', { count })
  }
  return t('welcome.screensMany', { count })
}

function formatRelativeOpenedAt(
  iso: string,
  locale: 'ru' | 'en',
  t: ReturnType<typeof useI18n>['t'],
): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''

  const now = new Date()
  const timeStr = date.toLocaleTimeString(locale === 'ru' ? 'ru-RU' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const diffDays = Math.round((startOfToday - startOfTarget) / 86_400_000)

  if (diffDays === 0) {
    return `${t('welcome.today')}, ${timeStr}`
  }
  if (diffDays === 1) {
    return `${t('welcome.yesterday')}, ${timeStr}`
  }
  const dayMonth = date
    .toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-US', {
      day: 'numeric',
      month: 'short',
    })
    .replace(/\.$/, '')
  return `${dayMonth}, ${timeStr}`
}

export function WelcomeScreen({
  recentProjects,
  isOpening,
  errorMessage,
  onCreateProject,
  onPickFolder,
  onOpenRecent,
  onTogglePinRecent,
  onEditRecent,
  onRemoveRecent,
}: WelcomeScreenProps) {
  const { locale, t } = useI18n()
  const [searchQuery, setSearchQuery] = useState('')

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return recentProjects
    return recentProjects.filter(
      (proj) =>
        proj.name.toLowerCase().includes(q) || proj.path.toLowerCase().includes(q),
    )
  }, [recentProjects, searchQuery])

  return (
    <main className="uf-welcome-stage" data-layer="Welcome Stage">
      <div className="uf-welcome-container">
        <section className="uf-welcome-hero" data-layer="Hero Panel">
          <div className="uf-welcome-hero-copy">
            <span className="uf-logo-stage" aria-hidden="true">
              <AppLogoIcon size={34} strokeWidth={19} />
            </span>
            <div>
              <h1 className="uf-welcome-title">{t('welcome.title')}</h1>
              <p className="uf-welcome-subtitle">{t('welcome.subtitle')}</p>
            </div>
          </div>

          <div className="uf-welcome-actions" data-layer="Primary Actions">
            <button
              type="button"
              className="uf-btn-primary"
              disabled={isOpening || !window.uiflow}
              onClick={onCreateProject}
            >
              <PlusIcon size={16} strokeWidth={1.75} />
              <span>{t('welcome.createProject')}</span>
            </button>
            <button
              type="button"
              className="uf-btn-secondary"
              disabled={isOpening || !window.uiflow}
              onClick={onPickFolder}
            >
              <FolderOpenIcon size={15} />
              <span>{isOpening ? t('welcome.opening') : t('welcome.openFolder')}</span>
            </button>
          </div>
        </section>

        {errorMessage && (
          <div className="alert-banner is-error" role="alert">
            <span>{errorMessage}</span>
          </div>
        )}

        <section className="uf-projects-section" data-layer="Recent Projects Grid">
          <div className="uf-projects-header">
            <div className="uf-recent-title-wrap">
              <ClockIcon size={15} />
              <span>{t('welcome.recentTitle')}</span>
              <span className="uf-recent-count">{filteredProjects.length}</span>
            </div>

            <div className="uf-recent-search">
              <SearchIcon size={13} />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder={t('welcome.recentSearchPlaceholder')}
                aria-label={t('welcome.recentSearchPlaceholder')}
              />
            </div>
          </div>

          {recentProjects.length === 0 ? (
            <div className="uf-recent-empty-box">{t('welcome.recentEmpty')}</div>
          ) : filteredProjects.length === 0 ? (
            <div className="uf-recent-empty-box">{t('welcome.recentNoMatches')}</div>
          ) : (
            <div className="uf-projects-grid">
              {filteredProjects.map((proj) => {
                const previews = proj.previews ?? []
                return (
                  <div
                    key={proj.path}
                    className={`uf-project-card ${proj.pinned ? 'is-pinned' : ''}`}
                    role="button"
                    tabIndex={0}
                    title={proj.path}
                    onClick={() => {
                      if (!isOpening) onOpenRecent(proj.path)
                    }}
                    onKeyDown={(event) => {
                      if ((event.key === 'Enter' || event.key === ' ') && !isOpening) {
                        event.preventDefault()
                        onOpenRecent(proj.path)
                      }
                    }}
                  >
                    <button
                      type="button"
                      className={`uf-icon-btn is-sm uf-project-card-action-btn uf-project-card-pin ${
                        proj.pinned ? 'is-pinned' : ''
                      }`}
                      title={proj.pinned ? t('welcome.unpinProject') : t('welcome.pinProject')}
                      aria-label={proj.pinned ? t('welcome.unpinProject') : t('welcome.pinProject')}
                      aria-pressed={Boolean(proj.pinned)}
                      disabled={isOpening}
                      onClick={(event) => {
                        event.stopPropagation()
                        onTogglePinRecent(proj.path)
                      }}
                    >
                      <PinIcon size={12} filled={Boolean(proj.pinned)} />
                    </button>

                    <div
                      className="uf-project-card-actions"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="uf-icon-btn is-sm uf-project-card-action-btn"
                        title={t('welcome.editProject')}
                        aria-label={t('welcome.editProject')}
                        disabled={isOpening}
                        onClick={(event) => {
                          event.stopPropagation()
                          onEditRecent(proj.path)
                        }}
                      >
                        <PencilEditIcon size={12} />
                      </button>
                      <button
                        type="button"
                        className="uf-icon-btn is-sm is-danger uf-project-card-action-btn"
                        title={t('welcome.removeRecent')}
                        aria-label={t('welcome.removeRecent')}
                        disabled={isOpening}
                        onClick={(event) => {
                          event.stopPropagation()
                          onRemoveRecent(proj.path)
                        }}
                      >
                        <CloseIcon size={12} strokeWidth={1.7} />
                      </button>
                    </div>

                    <div className="uf-canvas-thumb">
                      {previews.length > 0 ? (
                        previews.map((thumb, idx) => (
                          <div key={`${proj.path}-${idx}`} className="uf-mini-board">
                            <span className="uf-mini-board-label">{thumb.label}</span>
                            <div className="uf-mini-board-img-wrap">
                              <img
                                className="uf-mini-board-img"
                                src={thumb.dataUrl}
                                alt={thumb.label}
                                loading="lazy"
                              />
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="uf-canvas-thumb-empty">
                          <div className="uf-canvas-thumb-empty-box">
                            <AppLogoIcon size={24} strokeWidth={16} />
                          </div>
                          <span>{t('welcome.noPreviewYet')}</span>
                        </div>
                      )}
                    </div>

                    <div className="uf-project-meta">
                      <div className="uf-project-meta-top">
                        <span className="uf-recent-name">{proj.name}</span>
                        {proj.missing ? (
                          <span className="uf-recent-missing-badge">
                            {t('welcome.missingFolder')}
                          </span>
                        ) : typeof proj.screenCount === 'number' ? (
                          <span className="uf-recent-stats">
                            {formatScreenCount(proj.screenCount, t)}
                          </span>
                        ) : null}
                      </div>
                      <div className="uf-project-meta-bottom">
                        <span className="uf-recent-path">{proj.path}</span>
                        <span className="uf-recent-date">
                          {formatRelativeOpenedAt(proj.lastOpenedAt, locale, t)}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
