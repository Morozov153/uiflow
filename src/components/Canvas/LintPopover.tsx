import { useEffect, useRef } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Copy, RefreshCw, X } from 'lucide-react'
import { useI18n } from '../../i18n'
import type { LintIssue, ScreenLintResult } from '../../shared/types'

export interface LintPopoverState {
  screenId: string
  x: number
  y: number
}

interface LintPopoverProps {
  popover: LintPopoverState
  result: ScreenLintResult
  onSelectIssue: (screenId: string, issue: LintIssue) => void
  onCopyForAi: (markdown: string) => void
  onRerunScreen: (screenId: string) => void
  onClose: () => void
}

function formatSingleScreenIssuesForAi(result: ScreenLintResult): string {
  const lines = [
    `Fix the following UIFlow design-lint issues in \`${result.relativePath}\`:`,
    '',
  ]
  for (const issue of result.issues) {
    const level = issue.severity === 'error' ? 'ERROR' : 'WARN'
    const target = issue.elementLabel
      ? `${issue.elementTag ?? 'el'} "${issue.elementLabel}"`
      : (issue.elementTag ?? 'screen')
    lines.push(`- [${level}][${issue.rule}] ${target}: ${issue.message}`)
  }
  return lines.join('\n')
}

export function LintPopover({
  popover,
  result,
  onSelectIssue,
  onCopyForAi,
  onRerunScreen,
  onClose,
}: LintPopoverProps) {
  const { t } = useI18n()
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        onClose()
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', handlePointerDown, true)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown, true)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  const width = 376
  const maxHeight = 420
  const left = Math.min(popover.x, Math.max(12, window.innerWidth - width - 12))
  const top = Math.min(popover.y + 8, Math.max(12, window.innerHeight - maxHeight - 12))

  const errors = result.issues.filter((i) => i.severity === 'error')
  const warnings = result.issues.filter((i) => i.severity === 'warning')

  return (
    <div
      ref={ref}
      className="lint-popover"
      role="dialog"
      aria-label={t('lint.popoverTitle')}
      style={{ left: `${left}px`, top: `${top}px`, width: `${width}px` }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <header className="lint-popover-head">
        <div className="lint-popover-title-wrap">
          <strong title={result.title}>{result.title}</strong>
          <span className="lint-popover-summary">
            {result.errors === 0 && result.warnings === 0
              ? t('lint.allPassed')
              : t('lint.countsSummary', {
                  errors: result.errors,
                  warnings: result.warnings,
                })}
          </span>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('common.close')}
          onClick={onClose}
        >
          <X size={14} />
        </button>
      </header>

      <div className="lint-popover-body">
        {result.issues.length === 0 ? (
          <div className="lint-empty-ok">
            <CheckCircle2 size={20} />
            <span>{t('lint.noIssuesFound')}</span>
          </div>
        ) : (
          <>
            {errors.length > 0 && (
              <div className="lint-group">
                <div className="lint-group-label is-error">
                  {t('lint.errorsGroup', { count: errors.length })}
                </div>
                <ul className="lint-issue-list">
                  {errors.map((issue, idx) => (
                    <li key={`err-${idx}`}>
                      <button
                        type="button"
                        className="lint-issue-row is-error"
                        onClick={() => onSelectIssue(result.screenId, issue)}
                      >
                        <AlertCircle size={13} className="lint-issue-icon" />
                        <div className="lint-issue-text">
                          <span className="lint-issue-meta">
                            <code>{issue.rule}</code>
                            {issue.elementLabel ? ` · ${issue.elementLabel}` : ''}
                          </span>
                          <span className="lint-issue-msg">{issue.message}</span>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {warnings.length > 0 && (
              <div className="lint-group">
                <div className="lint-group-label is-warning">
                  {t('lint.warningsGroup', { count: warnings.length })}
                </div>
                <ul className="lint-issue-list">
                  {warnings.map((issue, idx) => (
                    <li key={`warn-${idx}`}>
                      <button
                        type="button"
                        className="lint-issue-row is-warning"
                        onClick={() => onSelectIssue(result.screenId, issue)}
                      >
                        <AlertTriangle size={13} className="lint-issue-icon" />
                        <div className="lint-issue-text">
                          <span className="lint-issue-meta">
                            <code>{issue.rule}</code>
                            {issue.elementLabel ? ` · ${issue.elementLabel}` : ''}
                          </span>
                          <span className="lint-issue-msg">{issue.message}</span>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      <footer className="lint-popover-foot">
        <button
          type="button"
          className="btn-ghost"
          onClick={() => onRerunScreen(result.screenId)}
        >
          <RefreshCw size={13} />
          <span>{t('lint.rerun')}</span>
        </button>

        {result.issues.length > 0 && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onCopyForAi(formatSingleScreenIssuesForAi(result))}
          >
            <Copy size={13} />
            <span>{t('lint.copyForAi')}</span>
          </button>
        )}
      </footer>
    </div>
  )
}
