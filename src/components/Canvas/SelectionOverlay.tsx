import type { SelectedLayerRef } from '../../shared/types'

interface SelectionOverlayProps {
  screenId: string
  zoom: number
  hoveredLayer: SelectedLayerRef | null
  selectedLayer: SelectedLayerRef | null
}

export function SelectionOverlay({
  screenId,
  zoom,
  hoveredLayer,
  selectedLayer,
}: SelectionOverlayProps) {
  const inverseScale = 1 / Math.max(zoom, 0.1)
  const showHover =
    hoveredLayer &&
    hoveredLayer.screenId === screenId &&
    (!selectedLayer ||
      selectedLayer.screenId !== hoveredLayer.screenId ||
      selectedLayer.path !== hoveredLayer.path)

  const showSelected = selectedLayer && selectedLayer.screenId === screenId

  if (!showHover && !showSelected) return null

  return (
    <div className="layer-overlay-root" aria-hidden="true">
      {showHover && hoveredLayer.rect.width > 0 && hoveredLayer.rect.height > 0 && (
        <div
          className="layer-box is-hover"
          style={{
            left: `${hoveredLayer.rect.x}px`,
            top: `${hoveredLayer.rect.y}px`,
            width: `${hoveredLayer.rect.width}px`,
            height: `${hoveredLayer.rect.height}px`,
            borderWidth: `${Math.max(1, 1.5 * inverseScale)}px`,
          }}
        >
          <span
            className="layer-box-tag is-hover"
            style={{ transform: `scale(${inverseScale})` }}
          >
            {hoveredLayer.label}
          </span>
        </div>
      )}

      {showSelected && selectedLayer.rect.width > 0 && selectedLayer.rect.height > 0 && (
        <div
          className="layer-box is-selected"
          style={{
            left: `${selectedLayer.rect.x}px`,
            top: `${selectedLayer.rect.y}px`,
            width: `${selectedLayer.rect.width}px`,
            height: `${selectedLayer.rect.height}px`,
            borderWidth: `${Math.max(1.5, 2 * inverseScale)}px`,
          }}
        >
          <span
            className="layer-box-tag is-selected"
            style={{ transform: `scale(${inverseScale})` }}
          >
            {selectedLayer.label} · {selectedLayer.rect.width} × {selectedLayer.rect.height}
          </span>
          <span
            className="layer-handle is-tl"
            style={{ transform: `translate(-50%, -50%) scale(${inverseScale})` }}
          />
          <span
            className="layer-handle is-tr"
            style={{ transform: `translate(50%, -50%) scale(${inverseScale})` }}
          />
          <span
            className="layer-handle is-bl"
            style={{ transform: `translate(-50%, 50%) scale(${inverseScale})` }}
          />
          <span
            className="layer-handle is-br"
            style={{ transform: `translate(50%, 50%) scale(${inverseScale})` }}
          />
        </div>
      )}
    </div>
  )
}
