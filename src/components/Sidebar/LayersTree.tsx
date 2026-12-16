import { memo, useCallback, useMemo, useState } from 'react'
import { useI18n } from '../../i18n'
import type { LayerNode, ScreenInfo, SelectedLayerRef } from '../../shared/types'
import {
  ButtonCapsuleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  ComponentDiamondIcon,
  EyeIcon,
  EyeOffIcon,
  FrameHashIcon,
  Grid2x2Icon,
  MonitorIcon,
  SearchIcon,
  SmartphoneIcon,
  TableIcon,
} from '../Icons'

interface LayersTreeProps {
  screens: ScreenInfo[]
  layersByScreen: Record<string, LayerNode[]>
  selectedScreenIds: string[]
  selectedLayer: SelectedLayerRef | null
  hoveredLayer: SelectedLayerRef | null
  onSelectScreen: (screenId: string, additive: boolean) => void
  onFocusScreen: (screenId: string) => void
  onSelectLayer: (layer: SelectedLayerRef) => void
  onHoverLayer: (layer: SelectedLayerRef | null) => void
  onToggleLayerVisibility: (screenId: string, layerPath: string, nextVisible: boolean) => void
}

function filterLayerNodes(nodes: LayerNode[], query: string): LayerNode[] {
  if (!query) return nodes
  const result: LayerNode[] = []
  for (const node of nodes) {
    const childMatches = filterLayerNodes(node.children, query)
    const selfMatches =
      node.label.toLowerCase().includes(query) ||
      node.tag.toLowerCase().includes(query) ||
      (node.textPreview?.toLowerCase().includes(query) ?? false)
    if (selfMatches || childMatches.length > 0) {
      result.push({ ...node, children: childMatches })
    }
  }
  return result
}

function ScreenDeviceIcon({ device }: { device: ScreenInfo['device'] }) {
  if (device === 'mobile' || device === 'tablet') return <SmartphoneIcon size={14} />
  return <MonitorIcon size={14} />
}

export function LayerKindIcon({
  tag,
  label,
  fromInclude,
}: {
  tag: string
  label?: string
  fromInclude?: string
}) {
  if (fromInclude) return <ComponentDiamondIcon size={14} />
  const t = tag.toLowerCase()
  const l = (label || '').toLowerCase()
  if (t === 'button' || t === 'a' || t === 'input' || t === 'select') {
    return <ButtonCapsuleIcon size={14} />
  }
  if (t === 'table' || t === 'thead' || t === 'tbody' || t === 'tr' || /таблиц|table/.test(l)) {
    return <TableIcon size={14} />
  }
  if (/kpi|grid|сетк|сводк|карточк/.test(l) || t === 'ul' || t === 'ol') {
    return <Grid2x2Icon size={14} />
  }
  return <FrameHashIcon size={14} />
}

interface LayerRowProps {
  screenId: string
  node: LayerNode
  depth: number
  forceExpand: boolean
  expandedPaths: Set<string>
  selectedPath: string | null
  hoveredPath: string | null
  onToggleExpand: (key: string) => void
  onSelectLayer: (layer: SelectedLayerRef) => void
  onHoverLayer: (layer: SelectedLayerRef | null) => void
  onToggleLayerVisibility: (screenId: string, layerPath: string, nextVisible: boolean) => void
}

const LayerRow = memo(function LayerRow({
  screenId,
  node,
  depth,
  forceExpand,
  expandedPaths,
  selectedPath,
  hoveredPath,
  onToggleExpand,
  onSelectLayer,
  onHoverLayer,
  onToggleLayerVisibility,
}: LayerRowProps) {
  const { t } = useI18n()
  const expandKey = `${screenId}::${node.path}`
  const hasChildren = node.children.length > 0
  const isExpanded = forceExpand || expandedPaths.has(expandKey)
  const isSelected = selectedPath === node.path
  const isHovered = hoveredPath === node.path

  const layerRef = useMemo<SelectedLayerRef>(
    () => ({
      screenId,
      path: node.path,
      label: node.label,
      tag: node.tag,
      fromInclude: node.fromInclude,
      rect: node.rect,
      visible: node.visible,
    }),
    [node.fromInclude, node.label, node.path, node.rect, node.tag, node.visible, screenId],
  )

  const paddingLeft = depth * 16

  return (
    <>
      <div
        className={`uf-layer-row ${isSelected ? 'is-selected' : ''} ${
          node.fromInclude ? 'is-component' : ''
        } ${!node.visible ? 'is-hidden' : ''}`}
        style={{
          paddingLeft: `${paddingLeft}px`,
          background: !isSelected && isHovered ? 'var(--color-surface)' : undefined,
        }}
        title={
          node.fromInclude
            ? `${node.label} <${node.tag}> · ${node.fromInclude}`
            : `${node.label} <${node.tag}>`
        }
        onClick={() => onSelectLayer(layerRef)}
        onMouseEnter={() => onHoverLayer(layerRef)}
        onMouseLeave={() => onHoverLayer(null)}
      >
        {hasChildren && (
          <button
            type="button"
            className="uf-layer-chevron-btn"
            aria-label={isExpanded ? 'Collapse' : 'Expand'}
            onClick={(event) => {
              event.stopPropagation()
              onToggleExpand(expandKey)
            }}
          >
            {isExpanded ? <ChevronDownIcon size={10} strokeWidth={1.8} /> : <ChevronRightIcon size={10} />}
          </button>
        )}

        <LayerKindIcon tag={node.tag} label={node.label} fromInclude={node.fromInclude} />

        <span className="uf-layer-name">{node.label}</span>

        <button
          type="button"
          className="uf-layer-eye"
          title={node.visible ? t('layers.hide') : t('layers.show')}
          aria-label={node.visible ? t('layers.hide') : t('layers.show')}
          onClick={(event) => {
            event.stopPropagation()
            onToggleLayerVisibility(screenId, node.path, !node.visible)
          }}
        >
          {node.visible ? <EyeIcon size={13} /> : <EyeOffIcon size={13} />}
        </button>
      </div>

      {hasChildren &&
        isExpanded &&
        node.children.map((child) => (
          <LayerRow
            key={child.path}
            screenId={screenId}
            node={child}
            depth={depth + 1}
            forceExpand={forceExpand}
            expandedPaths={expandedPaths}
            selectedPath={selectedPath}
            hoveredPath={hoveredPath}
            onToggleExpand={onToggleExpand}
            onSelectLayer={onSelectLayer}
            onHoverLayer={onHoverLayer}
            onToggleLayerVisibility={onToggleLayerVisibility}
          />
        ))}
    </>
  )
})

export const LayersTree = memo(function LayersTree({
  screens,
  layersByScreen,
  selectedScreenIds,
  selectedLayer,
  hoveredLayer,
  onSelectScreen,
  onFocusScreen,
  onSelectLayer,
  onHoverLayer,
  onToggleLayerVisibility,
}: LayersTreeProps) {
  const { t } = useI18n()
  const [sectionOpen, setSectionOpen] = useState(true)
  const [query, setQuery] = useState('')
  const [expandedScreens, setExpandedScreens] = useState<Set<string>>(() => new Set())
  const [expandedLayers, setExpandedLayers] = useState<Set<string>>(() => new Set())

  const normalizedQuery = query.trim().toLowerCase()
  const selectedScreenSet = useMemo(() => new Set(selectedScreenIds), [selectedScreenIds])

  const filteredItems = useMemo(() => {
    return screens
      .map((screen) => {
        const layers = layersByScreen[screen.id] ?? []
        if (!normalizedQuery) {
          return { screen, layers }
        }
        const screenMatches =
          screen.title.toLowerCase().includes(normalizedQuery) ||
          screen.fileName.toLowerCase().includes(normalizedQuery)
        const matchedLayers = filterLayerNodes(layers, normalizedQuery)
        if (!screenMatches && matchedLayers.length === 0) return null
        return {
          screen,
          layers: screenMatches && matchedLayers.length === 0 ? layers : matchedLayers,
        }
      })
      .filter((item): item is { screen: ScreenInfo; layers: LayerNode[] } => item !== null)
  }, [layersByScreen, normalizedQuery, screens])

  const toggleScreen = (screenId: string) => {
    setExpandedScreens((prev) => {
      const next = new Set(prev)
      if (next.has(screenId)) next.delete(screenId)
      else next.add(screenId)
      return next
    })
  }

  const toggleLayer = useCallback((key: string) => {
    setExpandedLayers((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  return (
    <section className="uf-sidebar-section is-grow" data-layer="Layers Section">
      <div className="uf-section-head">
        <button
          type="button"
          className="uf-section-toggle-btn"
          title={t('sidebar.toggleLayers')}
          aria-expanded={sectionOpen}
          onClick={() => setSectionOpen((prev) => !prev)}
        >
          <span>{t('layers.title')}</span>
          <span className="uf-section-count">{screens.length}</span>
          <ChevronDownIcon
            size={11}
            strokeWidth={1.7}
            className={`uf-section-chevron ${!sectionOpen ? 'is-collapsed' : ''}`}
          />
        </button>
      </div>

      {sectionOpen && (
        <>
          <div className="uf-search-box" data-layer="Layers Search">
            <SearchIcon size={13} />
            <input
              type="text"
              placeholder={t('layers.searchPlaceholder')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button
                type="button"
                className="uf-icon-btn is-sm"
                style={{ width: 18, height: 18 }}
                aria-label={t('layers.clearSearch')}
                onClick={() => setQuery('')}
              >
                <CloseIcon size={11} />
              </button>
            )}
          </div>

          {filteredItems.length === 0 ? (
            <p className="layers-empty">
              {normalizedQuery ? t('layers.noMatches') : t('layers.empty')}
            </p>
          ) : (
            <div className="uf-layers-tree">
              {filteredItems.map(({ screen, layers }, idx) => {
                const isExpanded =
                  Boolean(normalizedQuery) ||
                  expandedScreens.has(screen.id) ||
                  selectedLayer?.screenId === screen.id
                const isSelected =
                  selectedScreenSet.has(screen.id) &&
                  selectedLayer?.screenId !== screen.id

                return (
                  <div key={screen.id} style={{ marginTop: idx > 0 ? 4 : 0 }}>
                    <div
                      className={`uf-layer-row is-screen ${isSelected ? 'is-selected' : ''}`}
                      style={{ paddingLeft: 0 }}
                      title={`${screen.title} (${screen.width} × ${screen.height})`}
                      onClick={(event) =>
                        onSelectScreen(
                          screen.id,
                          event.ctrlKey || event.metaKey || event.shiftKey,
                        )
                      }
                      onDoubleClick={() => onFocusScreen(screen.id)}
                    >
                      <button
                        type="button"
                        className="uf-layer-chevron-btn"
                        aria-label={isExpanded ? 'Collapse' : 'Expand'}
                        disabled={layers.length === 0}
                        style={{ opacity: layers.length > 0 ? 1 : 0.25 }}
                        onClick={(event) => {
                          event.stopPropagation()
                          toggleScreen(screen.id)
                        }}
                      >
                        {isExpanded ? (
                          <ChevronDownIcon size={10} strokeWidth={1.8} />
                        ) : (
                          <ChevronRightIcon size={10} />
                        )}
                      </button>

                      <ScreenDeviceIcon device={screen.device} />
                      <span className="uf-layer-name">{screen.title}</span>
                    </div>

                    {isExpanded &&
                      layers.length > 0 &&
                      layers.map((node) => (
                        <LayerRow
                          key={node.path}
                          screenId={screen.id}
                          node={node}
                          depth={1}
                          forceExpand={Boolean(normalizedQuery)}
                          expandedPaths={expandedLayers}
                          selectedPath={selectedLayer?.screenId === screen.id ? selectedLayer.path : null}
                          hoveredPath={hoveredLayer?.screenId === screen.id ? hoveredLayer.path : null}
                          onToggleExpand={toggleLayer}
                          onSelectLayer={onSelectLayer}
                          onHoverLayer={onHoverLayer}
                          onToggleLayerVisibility={onToggleLayerVisibility}
                        />
                      ))}
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </section>
  )
})
