import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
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
  onReorderRecent: (orderedPaths: string[]) => void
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
  onReorderRecent,
  onEditRecent,
  onRemoveRecent,
}: WelcomeScreenProps) {
  const { locale, t } = useI18n()
  const [searchQuery, setSearchQuery] = useState('')
  const [draggingPath, setDraggingPath] = useState<string | null>(null)
  const [forbiddenTargetPath, setForbiddenTargetPath] = useState<string | null>(null)
  const [dragPreviewOrder, setDragPreviewOrder] = useState<RecentProject[] | null>(null)
  const stageRef = useRef<HTMLElement | null>(null)
  const dragOrderRef = useRef<RecentProject[] | null>(null)
  const suppressClickRef = useRef(false)
  const cleanupDragRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.()
    }
  }, [])

  const isSearching = searchQuery.trim().length > 0
  const canReorder = !isOpening && !isSearching && recentProjects.length > 1

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return dragPreviewOrder ?? recentProjects
    return recentProjects.filter(
      (proj) =>
        proj.name.toLowerCase().includes(q) || proj.path.toLowerCase().includes(q),
    )
  }, [dragPreviewOrder, recentProjects, searchQuery])

  const handleCardMouseDown = (
    event: ReactMouseEvent<HTMLDivElement>,
    proj: RecentProject,
  ) => {
    if (event.button !== 0 || !canReorder) return
    const targetEl = event.target as HTMLElement | null
    if (targetEl?.closest('button')) return

    cleanupDragRef.current?.()

    const startX = event.clientX
    const startY = event.clientY
    const dragPath = proj.path
    const dragPinned = Boolean(proj.pinned)
    const initialOrder = [...recentProjects]
    let active = false

    const handleMove = (moveEvent: MouseEvent) => {
      if (!active) {
        const dist = Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY)
        if (dist <= 6) return
        active = true
        suppressClickRef.current = true
        dragOrderRef.current = [...initialOrder]
        setDraggingPath(dragPath)
        setDragPreviewOrder([...initialOrder])
      }

      moveEvent.preventDefault()

      // Gentle vertical auto-scroll if the welcome stage is scrollable
      const stage = stageRef.current
      if (stage) {
        const rect = stage.getBoundingClientRect()
        const edge = 48
        if (moveEvent.clientY < rect.top + edge) {
          stage.scrollTop -= 12
        } else if (moveEvent.clientY > rect.bottom - edge) {
          stage.scrollTop += 12
        }
      }

      const hovered = document
        .elementFromPoint(moveEvent.clientX, moveEvent.clientY)
        ?.closest<HTMLElement>('[data-project-path]')
      const targetPath = hovered?.dataset.projectPath
      if (!hovered || !targetPath || targetPath === dragPath) {
        setForbiddenTargetPath(null)
        return
      }

      const targetPinned = hovered.dataset.projectPinned === 'true'
      if (targetPinned !== dragPinned) {
        // Enforce pinned/unpinned boundary: unpinned cards cannot enter pinned zone and vice versa
        setForbiddenTargetPath(targetPath)
        return
      }

      setForbiddenTargetPath(null)
      const currentOrder = dragOrderRef.current
      if (!currentOrder) return
      const fromIdx = currentOrder.findIndex((item) => item.path === dragPath)
      const toIdx = currentOrder.findIndex((item) => item.path === targetPath)
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return

      const nextOrder = [...currentOrder]
      const [moved] = nextOrder.splice(fromIdx, 1)
      nextOrder.splice(toIdx, 0, moved)
      dragOrderRef.current = nextOrder
      setDragPreviewOrder(nextOrder)
    }

    const cleanup = () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleFinish)
      window.removeEventListener('blur', handleFinish)
      cleanupDragRef.current = null
    }

    const handleFinish = () => {
      cleanup()
      if (!active) return
      const finalOrder = dragOrderRef.current
      dragOrderRef.current = null
      setDraggingPath(null)
      setForbiddenTargetPath(null)
      setDragPreviewOrder(null)

      if (
        finalOrder &&
        finalOrder.some((item, idx) => item.path !== initialOrder[idx]?.path)
      ) {
        onReorderRecent(finalOrder.map((item) => item.path))
      }

      window.requestAnimationFrame(() => {
        suppressClickRef.current = false
      })
    }

    cleanupDragRef.current = cleanup
    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleFinish)
    window.addEventListener('blur', handleFinish)
  }

  return (
    <main ref={stageRef} className="uf-welcome-stage" data-layer="Welcome Stage">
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
            <div
              className={`uf-projects-grid ${draggingPath ? 'is-reordering' : ''} ${
                forbiddenTargetPath ? 'is-forbidden' : ''
              }`}
            >
              {filteredProjects.map((proj) => {
                const previews = proj.previews ?? []
                const isDragging = draggingPath === proj.path
                const isForbiddenTarget = forbiddenTargetPath === proj.path
                return (
                  <div
                    key={proj.path}
                    data-project-path={proj.path}
                    data-project-pinned={proj.pinned ? 'true' : 'false'}
                    className={`uf-project-card ${proj.pinned ? 'is-pinned' : ''} ${
                      isDragging ? 'is-dragging' : ''
                    } ${isForbiddenTarget ? 'is-drop-forbidden' : ''}`}
                    role="button"
                    tabIndex={0}
                    title={proj.path}
                    onMouseDown={(event) => handleCardMouseDown(event, proj)}
                    onClick={() => {
                      if (suppressClickRef.current) return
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
                        <PencilEditIcon size={13} />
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
                                draggable={false}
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
