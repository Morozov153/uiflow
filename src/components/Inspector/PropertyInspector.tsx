import { memo, useEffect, useMemo, useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight } from 'lucide-react'
import { useI18n } from '../../i18n'
import type {
  CssTokenSwatch,
  ElementComputedStyles,
  ElementPatchPayload,
  SelectedLayerRef,
} from '../../shared/types'
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CollapseUpIcon,
  ComponentDiamondIcon,
  EyeIcon,
  PencilEditIcon,
  EyeOffIcon,
  TrashIcon,
} from '../Icons'
import { SlidingSegmentedControl } from '../SlidingSegmentedControl'

interface PropertyInspectorProps {
  layer: SelectedLayerRef
  styles: ElementComputedStyles | null
  tokens: CssTokenSwatch[]
  onPreviewPatch: (patch: ElementPatchPayload) => void
  onCommitPatch: (patch: ElementPatchPayload) => void
  onStartInlineEdit: () => void
  onCollapse: () => void
}

const SYSTEM_FONTS = [
  { label: 'Inter / System', value: "Inter, 'Segoe UI', -apple-system, sans-serif" },
  { label: 'Segoe UI', value: "'Segoe UI Variable', 'Segoe UI', sans-serif" },
  { label: 'Roboto', value: 'Roboto, Arial, sans-serif' },
  { label: 'Monospace', value: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace" },
]

function normalizeColorInputValue(hexOrCss: string): string {
  if (/^#[0-9a-f]{6}$/i.test(hexOrCss)) return hexOrCss
  if (/^#[0-9a-f]{3}$/i.test(hexOrCss)) {
    const [, r, g, b] = hexOrCss
    return `#${r}${r}${g}${g}${b}${b}`
  }
  return '#18181b'
}

export const PropertyInspector = memo(function PropertyInspector({
  layer,
  styles,
  tokens,
  onPreviewPatch,
  onCommitPatch,
  onStartInlineEdit,
  onCollapse,
}: PropertyInspectorProps) {
  const { t } = useI18n()
  const [textDraft, setTextDraft] = useState('')
  const [fontSizeDraft, setFontSizeDraft] = useState('14')
  const [lineHeightDraft, setLineHeightDraft] = useState('normal')
  const [radiusDraft, setRadiusDraft] = useState('0')
  const [borderWidthDraft, setBorderWidthDraft] = useState('0')
  const [paddingDraft, setPaddingDraft] = useState('0px')
  const [gapDraft, setGapDraft] = useState('0px')
  const [opacityDraft, setOpacityDraft] = useState(100)

  useEffect(() => {
    if (!styles) return
    setTextDraft(styles.textContent)
    setFontSizeDraft(styles.fontSize)
    setLineHeightDraft(styles.lineHeight)
    setRadiusDraft(styles.borderRadius)
    setBorderWidthDraft(styles.borderWidth)
    setPaddingDraft(styles.padding)
    setGapDraft(styles.gap)
    setOpacityDraft(Number.parseInt(styles.opacity, 10) || 100)
  }, [styles])

  const colorTokens = useMemo(
    () => tokens.filter((tok) => tok.kind === 'color').slice(0, 14),
    [tokens],
  )
  const fontTokens = useMemo(
    () => tokens.filter((tok) => tok.kind === 'font'),
    [tokens],
  )

  const applyStyle = (prop: string, value: string, commit = true) => {
    const patch: ElementPatchPayload = { styles: { [prop]: value } }
    onPreviewPatch(patch)
    if (commit) onCommitPatch(patch)
  }

  const isFlexOrGrid = Boolean(
    styles && (styles.display.includes('flex') || styles.display.includes('grid')),
  )

  const includeSource = layer.fromInclude ?? styles?.fromInclude

  if (includeSource) {
    return (
      <aside className="uf-inspector" aria-label={t('inspector.title')}>
        <header className="uf-inspector-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <button
              type="button"
              className="uf-icon-btn is-sm"
              title={t('inspector.collapse')}
              aria-label={t('inspector.collapse')}
              onClick={onCollapse}
            >
              <CollapseUpIcon size={13} />
            </button>
            <div className="uf-inspector-title-wrap">
              <span className="uf-inspector-title" title={layer.label}>
                {layer.label}
              </span>
              <span className="uf-inspector-tag">&lt;{layer.tag}&gt;</span>
            </div>
          </div>
        </header>

        <div className="uf-inspector-body">
          <div className="inspector-include-notice">
            <ComponentDiamondIcon size={16} />
            <div>
              <strong>{t('inspector.masterComponentTitle')}</strong>
              <p>{t('inspector.masterComponentDesc', { file: includeSource })}</p>
            </div>
          </div>
        </div>
      </aside>
    )
  }

  return (
    <aside className="uf-inspector" aria-label={t('inspector.title')}>
      <header className="uf-inspector-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <button
            type="button"
            className="uf-icon-btn is-sm"
            title={t('inspector.collapse')}
            aria-label={t('inspector.collapse')}
            onClick={onCollapse}
          >
            <CollapseUpIcon size={13} />
          </button>
          <div className="uf-inspector-title-wrap">
            <span className="uf-inspector-title" title={layer.label}>
              {layer.label}
            </span>
            <span className="uf-inspector-tag">&lt;{layer.tag}&gt;</span>
          </div>
        </div>
      </header>

      <div className="uf-inspector-quick">
        <span className="uf-inspector-dims">
          {layer.rect.width} × {layer.rect.height}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {styles?.canReorder && (
            <>
              <button
                type="button"
                className="uf-icon-btn is-sm"
                title={t('inspector.moveUp')}
                aria-label={t('inspector.moveUp')}
                disabled={styles.siblingIndex <= 0}
                onClick={() => onCommitPatch({ reorderDirection: 'up' })}
              >
                <ChevronUpIcon size={13} />
              </button>
              <button
                type="button"
                className="uf-icon-btn is-sm"
                title={t('inspector.moveDown')}
                aria-label={t('inspector.moveDown')}
                disabled={styles.siblingIndex >= styles.siblingCount - 1}
                onClick={() => onCommitPatch({ reorderDirection: 'down' })}
              >
                <ChevronDownIcon size={13} />
              </button>
            </>
          )}

          <button
            type="button"
            className="uf-icon-btn is-sm"
            title={layer.visible ? t('layers.hide') : t('layers.show')}
            aria-label={layer.visible ? t('layers.hide') : t('layers.show')}
            onClick={() => onCommitPatch({ visible: !layer.visible })}
          >
            {layer.visible ? <EyeIcon size={13} /> : <EyeOffIcon size={13} />}
          </button>

          <button
            type="button"
            className="uf-icon-btn is-sm is-danger"
            title={t('inspector.deleteElement')}
            aria-label={t('inspector.deleteElement')}
            onClick={() => onCommitPatch({ deleted: true })}
          >
            <TrashIcon size={13} />
          </button>
        </div>
      </div>

      {!styles ? (
        <div className="inspector-loading">{t('inspector.loading')}</div>
      ) : (
        <div className="uf-inspector-body">
          {styles.isTextEditable && (
            <section className="uf-insp-sec">
              <div className="uf-insp-sec-head">
                <span>{t('inspector.text')}</span>
                <button
                  type="button"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    fontSize: 11,
                    color: 'var(--color-text-secondary)',
                    padding: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                  onClick={onStartInlineEdit}
                >
                  <PencilEditIcon size={12} />
                  <span>{t('inspector.editOnCanvas')}</span>
                </button>
              </div>
              <textarea
                className="inspector-textarea"
                rows={2}
                value={textDraft}
                onChange={(e) => {
                  const val = e.target.value
                  setTextDraft(val)
                  onPreviewPatch({ text: val })
                }}
                onBlur={() => {
                  if (textDraft !== styles.textContent) {
                    onCommitPatch({ text: textDraft })
                  }
                }}
              />
            </section>
          )}

          <section className="inspector-section">
            <div className="inspector-section-head">
              <span>{t('inspector.typography')}</span>
            </div>

            <div className="inspector-field">
              <label>{t('inspector.fontFamily')}</label>
              <select
                className="inspector-select"
                value=""
                onChange={(e) => {
                  if (e.target.value) applyStyle('font-family', e.target.value, true)
                }}
              >
                <option value="">
                  {styles.fontFamily.split(',')[0]?.replace(/['"]/g, '') || 'Default'}
                </option>
                {fontTokens.map((ft) => (
                  <option key={ft.name} value={`var(${ft.name})`}>
                    {ft.name} ({ft.value.slice(0, 22)})
                  </option>
                ))}
                {SYSTEM_FONTS.map((sf) => (
                  <option key={sf.label} value={sf.value}>
                    {sf.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="inspector-grid-2">
              <div className="inspector-field">
                <label>{t('inspector.fontSize')}</label>
                <input
                  type="number"
                  min={8}
                  max={140}
                  className="inspector-input"
                  value={fontSizeDraft}
                  onChange={(e) => {
                    setFontSizeDraft(e.target.value)
                    if (e.target.value) applyStyle('font-size', `${e.target.value}px`, false)
                  }}
                  onBlur={() => {
                    if (fontSizeDraft) applyStyle('font-size', `${fontSizeDraft}px`, true)
                  }}
                />
              </div>

              <div className="inspector-field">
                <label>{t('inspector.fontWeight')}</label>
                <select
                  className="inspector-select"
                  value={styles.fontWeight}
                  onChange={(e) => applyStyle('font-weight', e.target.value, true)}
                >
                  <option value="400">400 Regular</option>
                  <option value="500">500 Medium</option>
                  <option value="600">600 Semibold</option>
                  <option value="700">700 Bold</option>
                </select>
              </div>
            </div>

            <div className="inspector-grid-2">
              <div className="inspector-field">
                <label>{t('inspector.lineHeight')}</label>
                <input
                  type="text"
                  className="inspector-input"
                  value={lineHeightDraft}
                  onChange={(e) => setLineHeightDraft(e.target.value)}
                  onBlur={() => {
                    const trimmed = lineHeightDraft.trim()
                    if (!trimmed) return
                    const val = /^\d+(\.\d+)?$/.test(trimmed)
                      ? Number(trimmed) > 4
                        ? `${trimmed}px`
                        : trimmed
                      : trimmed
                    applyStyle('line-height', val, true)
                  }}
                />
              </div>

              <div className="inspector-field">
                <label>{t('inspector.align')}</label>
                <SlidingSegmentedControl<'left' | 'center' | 'right'>
                  fullWidth
                  value={
                    styles.textAlign === 'center'
                      ? 'center'
                      : styles.textAlign === 'right' || styles.textAlign === 'end'
                        ? 'right'
                        : 'left'
                  }
                  onChange={(align) => applyStyle('text-align', align, true)}
                  ariaLabel={t('inspector.align')}
                  options={[
                    { value: 'left', ariaLabel: 'Left', label: <AlignLeft size={12} /> },
                    { value: 'center', ariaLabel: 'Center', label: <AlignCenter size={12} /> },
                    { value: 'right', ariaLabel: 'Right', label: <AlignRight size={12} /> },
                  ]}
                />
              </div>
            </div>

            <div className="inspector-field">
              <label>{t('inspector.textColor')}</label>
              <div className="color-input-row">
                <input
                  type="color"
                  className="color-swatch-picker"
                  value={normalizeColorInputValue(styles.color)}
                  onChange={(e) => applyStyle('color', e.target.value, false)}
                  onBlur={(e) => applyStyle('color', e.target.value, true)}
                />
                <input
                  type="text"
                  className="inspector-input is-mono"
                  defaultValue={styles.color}
                  key={`text-col-${layer.path}-${styles.color}`}
                  onBlur={(e) => {
                    const v = e.target.value.trim()
                    if (v && v !== styles.color) applyStyle('color', v, true)
                  }}
                />
              </div>
              {colorTokens.length > 0 && (
                <div className="token-swatches">
                  {colorTokens.map((tok) => (
                    <button
                      key={`tc-${tok.name}`}
                      type="button"
                      className="token-swatch-btn"
                      style={{ backgroundColor: tok.value }}
                      title={`${tok.name}: ${tok.value}`}
                      onClick={() => applyStyle('color', `var(${tok.name})`, true)}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="inspector-section">
            <div className="inspector-section-head">
              <span>{t('inspector.appearance')}</span>
            </div>

            <div className="inspector-field">
              <div className="inspector-field-head">
                <label>{t('inspector.background')}</label>
                <button
                  type="button"
                  className="link-mini-btn"
                  onClick={() => applyStyle('background-color', 'transparent', true)}
                >
                  {t('inspector.transparent')}
                </button>
              </div>
              <div className="color-input-row">
                <input
                  type="color"
                  className="color-swatch-picker"
                  value={normalizeColorInputValue(styles.backgroundColor)}
                  onChange={(e) => applyStyle('background-color', e.target.value, false)}
                  onBlur={(e) => applyStyle('background-color', e.target.value, true)}
                />
                <input
                  type="text"
                  className="inspector-input is-mono"
                  defaultValue={styles.backgroundColor}
                  key={`bg-col-${layer.path}-${styles.backgroundColor}`}
                  onBlur={(e) => {
                    const v = e.target.value.trim()
                    if (v && v !== styles.backgroundColor) {
                      applyStyle('background-color', v, true)
                    }
                  }}
                />
              </div>
              {colorTokens.length > 0 && (
                <div className="token-swatches">
                  {colorTokens.map((tok) => (
                    <button
                      key={`bg-${tok.name}`}
                      type="button"
                      className="token-swatch-btn"
                      style={{ backgroundColor: tok.value }}
                      title={`${tok.name}: ${tok.value}`}
                      onClick={() => applyStyle('background-color', `var(${tok.name})`, true)}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="inspector-grid-2">
              <div className="inspector-field">
                <label>{t('inspector.radius')}</label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  className="inspector-input"
                  value={radiusDraft}
                  onChange={(e) => {
                    setRadiusDraft(e.target.value)
                    if (e.target.value !== '') {
                      applyStyle('border-radius', `${e.target.value}px`, false)
                    }
                  }}
                  onBlur={() => {
                    if (radiusDraft !== '') {
                      applyStyle('border-radius', `${radiusDraft}px`, true)
                    }
                  }}
                />
              </div>

              <div className="inspector-field">
                <label>{t('inspector.borderWidth')}</label>
                <input
                  type="number"
                  min={0}
                  max={24}
                  className="inspector-input"
                  value={borderWidthDraft}
                  onChange={(e) => {
                    setBorderWidthDraft(e.target.value)
                    if (e.target.value !== '') {
                      const bw = Number(e.target.value)
                      const patch: ElementPatchPayload = {
                        styles:
                          bw > 0
                            ? {
                                'border-width': `${bw}px`,
                                'border-style': 'solid',
                                'border-color':
                                  styles.borderColor === 'transparent'
                                    ? '#d4d4cf'
                                    : styles.borderColor,
                              }
                            : { 'border-width': '0px' },
                      }
                      onPreviewPatch(patch)
                    }
                  }}
                  onBlur={() => {
                    if (borderWidthDraft !== '') {
                      const bw = Number(borderWidthDraft)
                      onCommitPatch({
                        styles:
                          bw > 0
                            ? {
                                'border-width': `${bw}px`,
                                'border-style': 'solid',
                                'border-color':
                                  styles.borderColor === 'transparent'
                                    ? '#d4d4cf'
                                    : styles.borderColor,
                              }
                            : { 'border-width': '0px' },
                      })
                    }
                  }}
                />
              </div>
            </div>

            <div className="inspector-field">
              <label>{t('inspector.borderColor')}</label>
              <div className="color-input-row">
                <input
                  type="color"
                  className="color-swatch-picker"
                  value={normalizeColorInputValue(styles.borderColor)}
                  onChange={(e) => applyStyle('border-color', e.target.value, false)}
                  onBlur={(e) => applyStyle('border-color', e.target.value, true)}
                />
                <input
                  type="text"
                  className="inspector-input is-mono"
                  defaultValue={styles.borderColor}
                  key={`bd-col-${layer.path}-${styles.borderColor}`}
                  onBlur={(e) => {
                    const v = e.target.value.trim()
                    if (v && v !== styles.borderColor) applyStyle('border-color', v, true)
                  }}
                />
              </div>
            </div>

            <div className="inspector-field">
              <div className="inspector-field-head">
                <label>{t('inspector.opacity')}</label>
                <span className="inspector-value-hint">{opacityDraft}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={opacityDraft}
                onChange={(e) => {
                  const pct = Number(e.target.value)
                  setOpacityDraft(pct)
                  applyStyle('opacity', String(Number((pct / 100).toFixed(2))), false)
                }}
                onPointerUp={() => {
                  applyStyle('opacity', String(Number((opacityDraft / 100).toFixed(2))), true)
                }}
                onKeyUp={() => {
                  applyStyle('opacity', String(Number((opacityDraft / 100).toFixed(2))), true)
                }}
                onBlur={() => {
                  applyStyle('opacity', String(Number((opacityDraft / 100).toFixed(2))), true)
                }}
              />
            </div>

            <div className="inspector-grid-2">
              <div className="inspector-field">
                <label>{t('inspector.padding')}</label>
                <input
                  type="text"
                  className="inspector-input is-mono"
                  value={paddingDraft}
                  onChange={(e) => setPaddingDraft(e.target.value)}
                  onBlur={() => {
                    if (paddingDraft.trim()) applyStyle('padding', paddingDraft.trim(), true)
                  }}
                />
              </div>

              {isFlexOrGrid && (
                <div className="inspector-field">
                  <label>{t('inspector.gap')}</label>
                  <input
                    type="text"
                    className="inspector-input is-mono"
                    value={gapDraft}
                    onChange={(e) => setGapDraft(e.target.value)}
                    onBlur={() => {
                      if (gapDraft.trim()) applyStyle('gap', gapDraft.trim(), true)
                    }}
                  />
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </aside>
  )
})
