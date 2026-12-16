import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import type { PageInfo, ProjectMode } from '../../shared/types'
import { CheckIcon, CloseIcon, FilePageIcon, PencilEditIcon, TrashIcon } from '../Icons'

interface PagesListProps {
  pages: PageInfo[]
  activePageSlug: string
  mode: ProjectMode
  isMutating: boolean
  maxHeight: number
  onSelectPage: (slug: string) => void
  onRenamePage: (slug: string, nextName: string) => Promise<void>
  onDeletePage: (slug: string) => Promise<void>
}

export function PagesList({
  pages,
  activePageSlug,
  mode,
  isMutating,
  maxHeight,
  onSelectPage,
  onRenamePage,
  onDeletePage,
}: PagesListProps) {
  const { t } = useI18n()
  const [editingSlug, setEditingSlug] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (editingSlug && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [editingSlug])

  const startRename = (page: PageInfo) => {
    setConfirmDeleteSlug(null)
    setEditingSlug(page.slug)
    setEditValue(page.name)
  }

  const commitRename = async () => {
    if (!editingSlug) return
    const slug = editingSlug
    const trimmed = editValue.trim()
    setEditingSlug(null)
    const original = pages.find((p) => p.slug === slug)?.name
    if (trimmed && trimmed !== original) {
      await onRenamePage(slug, trimmed)
    }
  }

  const canModifyPages = mode === 'pages'

  return (
    <section className="uf-sidebar-section" data-layer="Pages Section">
      <div className="uf-pages-scroll-wrap" style={{ maxHeight: `${maxHeight}px` }}>
        {pages.map((page) => {
          const isActive = activePageSlug === page.slug
          const isEditing = editingSlug === page.slug
          const isConfirmingDelete = confirmDeleteSlug === page.slug

          if (isEditing) {
            return (
              <div key={page.slug} className="uf-page-row is-active">
                <input
                  ref={inputRef}
                  type="text"
                  className="uf-insp-input"
                  style={{ height: 24, fontSize: 12 }}
                  value={editValue}
                  onChange={(event) => setEditValue(event.target.value)}
                  onBlur={() => void commitRename()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void commitRename()
                    } else if (event.key === 'Escape') {
                      setEditingSlug(null)
                    }
                  }}
                />
              </div>
            )
          }

          if (isConfirmingDelete) {
            return (
              <div key={page.slug} className="uf-page-row is-active">
                <span className="uf-page-name" title={page.name}>
                  {t('sidebar.deleteConfirm', { name: page.name })}
                </span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                  <button
                    type="button"
                    className="uf-icon-btn is-sm is-danger"
                    aria-label={t('common.confirm')}
                    disabled={isMutating}
                    onClick={() => {
                      setConfirmDeleteSlug(null)
                      void onDeletePage(page.slug)
                    }}
                  >
                    <CheckIcon size={12} />
                  </button>
                  <button
                    type="button"
                    className="uf-icon-btn is-sm"
                    aria-label={t('common.cancel')}
                    onClick={() => setConfirmDeleteSlug(null)}
                  >
                    <CloseIcon size={12} />
                  </button>
                </div>
              </div>
            )
          }

          return (
            <div
              key={page.slug}
              className={`uf-page-row ${isActive ? 'is-active' : ''}`}
              role="button"
              tabIndex={0}
              title={page.name}
              onClick={() => onSelectPage(page.slug)}
              onDoubleClick={() => {
                if (canModifyPages) startRename(page)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelectPage(page.slug)
                }
              }}
            >
              <span className="uf-page-row-left">
                <FilePageIcon size={13} />
                <span className="uf-page-name">{page.name}</span>
              </span>

              <span className="uf-section-count uf-page-count-badge">{page.screenCount}</span>

              {canModifyPages && (
                <span
                  className="uf-page-row-actions"
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    className="uf-icon-btn is-sm"
                    title={t('sidebar.renamePage')}
                    aria-label={t('sidebar.renamePage')}
                    disabled={isMutating}
                    onClick={() => startRename(page)}
                  >
                    <PencilEditIcon size={12} />
                  </button>
                  {pages.length > 1 && (
                    <button
                      type="button"
                      className="uf-icon-btn is-sm is-danger"
                      title={t('sidebar.deletePage')}
                      aria-label={t('sidebar.deletePage')}
                      disabled={isMutating}
                      onClick={() => setConfirmDeleteSlug(page.slug)}
                    >
                      <TrashIcon size={12} />
                    </button>
                  )}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
