import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
} from 'react'

export interface SlidingSegmentOption<T extends string | number> {
  value: T
  label: ReactNode
  title?: string
  ariaLabel?: string
  className?: string
  disabled?: boolean
}

interface SlidingSegmentedControlProps<T extends string | number> {
  value: T
  options: SlidingSegmentOption<T>[]
  onChange: (value: T) => void
  ariaLabel: string
  className?: string
  fullWidth?: boolean
  onOptionMouseEnter?: (value: T) => void
  onOptionMouseLeave?: (value: T) => void
  onOptionFocus?: (value: T, event: FocusEvent<HTMLButtonElement>) => void
  onOptionBlur?: (value: T) => void
  renderOptionOverlay?: (value: T) => ReactNode
}

interface ThumbMetrics {
  left: number
  width: number
  ready: boolean
  animated: boolean
}

export function SlidingSegmentedControl<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
  fullWidth = false,
  onOptionMouseEnter,
  onOptionMouseLeave,
  onOptionFocus,
  onOptionBlur,
  renderOptionOverlay,
}: SlidingSegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const itemRefs = useRef<Map<T, HTMLDivElement>>(new Map())
  const hasMeasuredRef = useRef(false)
  const [thumb, setThumb] = useState<ThumbMetrics>({
    left: 0,
    width: 0,
    ready: false,
    animated: false,
  })

  const measure = useCallback(() => {
    const activeEl = itemRefs.current.get(value)
    if (!activeEl) return
    const nextLeft = activeEl.offsetLeft
    const nextWidth = activeEl.offsetWidth
    if (nextWidth <= 0) return

    const wasMeasured = hasMeasuredRef.current
    hasMeasuredRef.current = true
    setThumb((prev) => {
      if (
        prev.ready &&
        Math.abs(prev.left - nextLeft) < 0.5 &&
        Math.abs(prev.width - nextWidth) < 0.5 &&
        prev.animated === wasMeasured
      ) {
        return prev
      }
      return {
        left: nextLeft,
        width: nextWidth,
        ready: true,
        animated: wasMeasured,
      }
    })
  }, [value])

  const optionsKey = options.map((o) => String(o.value)).join('|')

  useLayoutEffect(() => {
    measure()
  }, [measure, optionsKey])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const observer = new ResizeObserver(() => {
      measure()
    })
    observer.observe(track)
    itemRefs.current.forEach((el) => observer.observe(el))

    let cancelled = false
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) measure()
      })
    }

    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [measure, optionsKey])

  const setItemRef = useCallback((optValue: T, node: HTMLDivElement | null) => {
    if (node) {
      itemRefs.current.set(optValue, node)
    } else {
      itemRefs.current.delete(optValue)
    }
  }, [])

  return (
    <div
      ref={trackRef}
      className={`uf-sliding-switch ${fullWidth ? 'is-full-width' : ''} ${className}`.trim()}
      role="group"
      aria-label={ariaLabel}
    >
      <span
        aria-hidden="true"
        className={`uf-sliding-thumb ${thumb.ready ? 'is-ready' : ''} ${
          thumb.animated ? 'is-animated' : ''
        }`}
        style={{
          width: thumb.width > 0 ? `${thumb.width}px` : undefined,
          transform: `translate3d(${thumb.left}px, 0, 0)`,
        }}
      />

      {options.map((opt) => {
        const isActive = opt.value === value
        return (
          <div
            key={String(opt.value)}
            ref={(node) => setItemRef(opt.value, node)}
            className="uf-sliding-option-wrap"
            onMouseEnter={onOptionMouseEnter ? () => onOptionMouseEnter(opt.value) : undefined}
            onMouseLeave={onOptionMouseLeave ? () => onOptionMouseLeave(opt.value) : undefined}
          >
            <button
              type="button"
              className={`uf-sliding-option ${isActive ? 'is-active' : ''} ${
                opt.className ?? ''
              }`.trim()}
              aria-pressed={isActive}
              aria-label={opt.ariaLabel}
              title={opt.title}
              disabled={opt.disabled}
              onClick={(event) => {
                event.preventDefault()
                if (!opt.disabled) onChange(opt.value)
              }}
              onFocus={onOptionFocus ? (e) => onOptionFocus(opt.value, e) : undefined}
              onBlur={onOptionBlur ? () => onOptionBlur(opt.value) : undefined}
            >
              {opt.label}
            </button>
            {renderOptionOverlay ? renderOptionOverlay(opt.value) : null}
          </div>
        )
      })}
    </div>
  )
}
