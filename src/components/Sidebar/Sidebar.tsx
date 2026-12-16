import { memo, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import type { LayerNode, ProjectState, ScreenInfo, SelectedLayerRef } from '../../shared/types'
import { ChevronDownIcon, CollapseUpIcon, PlusIcon } from '../Icons'
import { LayersTree } from './LayersTree'
import { PagesList } from './PagesList'

interface SidebarProps {
  project: ProjectState
  activePageSlug: string
  visibleScreens: ScreenInfo[]
  layersByScreen: Record<string, LayerNode[]>
  selectedScreenIds: string[]
  selectedLayer: SelectedLayerRef | null
  hoveredLayer: SelectedLayerRef | null
  isMutating: boolean
  onCollapse: () => void
  onSelectPage: (slug: string) => void
  onCreatePage: (name: string) => Promise<void>
  onRenamePage: (slug: string, nextName: string) => Promise<void>
  onDeletePage: (slug: string) => Promise<void>
  onSelectScreen: (screenId: string, additive: boolean) => void
  onFocusScreen: (screenId: string) => void
  onSelectLayer: (layer: SelectedLayerRef) => void
  onHoverLayer: (layer: SelectedLayerRef | null) => void
  onToggleLayerVisibility: (screenId: string, layerPath: string, nextVisible: boolean) => void
}

export const Sidebar = memo(function Sidebar({
  project,
  activePageSlug,
  visibleScreens,
  layersByScreen,
  selectedScreenIds,
  selectedLayer,
  hoveredLayer,
  isMutating,
  onCollapse,
  onSelectPage,
  onCreatePage,
  onRenamePage,
  onDeletePage,
  onSelectScreen,
  onFocusScreen,
  onSelectLayer,
  onHoverLayer,
  onToggleLayerVisibility,
}: SidebarProps) {
  const { t } = useI18n()
  const [pagesOpen, setPagesOpen] = useState(true)
  const [pagesHeight, setPagesHeight] = useState(128)
  const resizeStartRef = useRef<{ startY: number; startHeight: number } | null>(null)

  const handleCreate = async () => {
    const nextNum = project.pages.length + 1
    await onCreatePage(t('project.newPageDefault', { n: nextNum }))
  }

  const handleResizerMouseDown = (event: React.MouseEvent) => {
    event.preventDefault()
    resizeStartRef.current = { startY: event.clientY, startHeight: pagesHeight }

    const onMove = (moveEvent: MouseEvent) => {
      const start = resizeStartRef.current
      if (!start) return
      const next = Math.max(36, Math.min(360, start.startHeight + (moveEvent.clientY - start.startY)))
      setPagesHeight(next)
    }

    const onUp = () => {
      resizeStartRef.current = null
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const canModifyPages = project.mode === 'pages'

  return (
    <aside className="uf-sidebar" data-layer="Sidebar">
      <div className="uf-sidebar-head-bar" data-layer="Sidebar Header">
        <button
          type="button"
          className="uf-section-toggle-btn"
          title={t('sidebar.togglePages')}
          aria-expanded={pagesOpen}
          onClick={() => setPagesOpen((prev) => !prev)}
        >
          <span>{t('project.pagesTitle')}</span>
          <span className="uf-section-count">{project.pages.length}</span>
          <ChevronDownIcon
            size={11}
            strokeWidth={1.7}
            className={`uf-section-chevron ${!pagesOpen ? 'is-collapsed' : ''}`}
          />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {canModifyPages && (
            <button
              type="button"
              className="uf-icon-btn is-sm"
              title={t('project.newPage')}
              aria-label={t('project.newPage')}
              disabled={isMutating}
              onClick={() => void handleCreate()}
            >
              <PlusIcon size={13} strokeWidth={1.6} />
            </button>
          )}
          <button
            type="button"
            className="uf-icon-btn is-sm"
            title={`${t('sidebar.collapse')} (Ctrl+\\)`}
            aria-label={t('sidebar.collapse')}
            onClick={onCollapse}
          >
            <CollapseUpIcon size={13} />
          </button>
        </div>
      </div>

      {pagesOpen && (
        <>
          <PagesList
            pages={project.pages}
            activePageSlug={activePageSlug}
            mode={project.mode}
            isMutating={isMutating}
            maxHeight={pagesHeight}
            onSelectPage={onSelectPage}
            onRenamePage={onRenamePage}
            onDeletePage={onDeletePage}
          />

          <div
            className="uf-pages-resizer"
            role="separator"
            aria-orientation="horizontal"
            title={t('sidebar.resizePages')}
            onMouseDown={handleResizerMouseDown}
          >
            <span className="uf-pages-resizer-pill" />
          </div>
        </>
      )}

      <LayersTree
        screens={visibleScreens}
        layersByScreen={layersByScreen}
        selectedScreenIds={selectedScreenIds}
        selectedLayer={selectedLayer}
        hoveredLayer={hoveredLayer}
        onSelectScreen={onSelectScreen}
        onFocusScreen={onFocusScreen}
        onSelectLayer={onSelectLayer}
        onHoverLayer={onHoverLayer}
        onToggleLayerVisibility={onToggleLayerVisibility}
      />

      <footer className="uf-sidebar-footer" data-layer="Sidebar Footer">
        <span className="uf-sidebar-path" title={project.rootPath}>
          {project.rootPath}
        </span>
      </footer>
    </aside>
  )
})
